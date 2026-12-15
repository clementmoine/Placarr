/**
 * Ouvre un item scellé (known_bundle / mixed_bundle / pack_container) —
 * étapes 4–6.
 *
 * Transaction : event `opened` + `openedAt` ; matérialise les enfants
 * (cartes + pile de scellés) ; liens `content` ; shell optionnel.
 * Body optionnel : `takeSealedCount`, `childBoosterSlug`, `packCount`.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { countsAsOwned } from "@/core/collect/itemAbsence";
import { buildPresenceEvent } from "@/core/collect/itemAbsence";
import { presentItemFromStorage } from "@/core/collect/present";
import { parseSealedSkuKey, planSealedOpen } from "@/core/collect/sealedOpen";
import { withRequestUiLocale } from "@/core/locale/serverPreference";
import { requireOwner } from "@/lib/auth";
import { loadSealedProductEntries } from "@/lib/collect/sealedProductsLoad";
import {
  claimSealedOpening,
  createSealedChildren,
  itemEventSnapshot,
  loadSealedLifecycleItem,
  loadSealedPrintTitles,
} from "@/lib/collect/sealedLifecycle";
import { prisma } from "@/lib/db/prisma";
import { readJsonBody } from "@/lib/http/requestBody";
import { allocateUniqueItemSlug } from "@/lib/routing/itemSlug";
import { randomUUID } from "node:crypto";

const openBody = z.object({
  createShell: z.boolean().nullish(),
  childBoosterSlug: z.string().nullish(),
  packCount: z.number().nullish(),
  takeSealedCount: z.number().nullish(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ itemId: string }> },
) {
  return withRequestUiLocale(req, async (uiLocale) => {
    const auth = await requireOwner();
    if (auth instanceof NextResponse) return auth;
    if (auth.user.role === "guest") {
      return NextResponse.json(
        { error: "Guests cannot open sealed items" },
        { status: 403 },
      );
    }

    const { itemId: rawId } = await context.params;
    const shelfIdParam = req.nextUrl.searchParams.get("shelfId");
    const body = await readJsonBody(req, openBody, { allowEmpty: true });
    if (body instanceof NextResponse) return body;
    const createShell = body.createShell === true;
    const childBoosterSlug = body.childBoosterSlug?.trim();
    const packCount =
      body.packCount != null && body.packCount > 0
        ? Math.floor(body.packCount)
        : null;
    const takeSealedCount =
      body.takeSealedCount != null ? Math.floor(body.takeSealedCount) : null;

    const item = await loadSealedLifecycleItem(
      rawId,
      shelfIdParam,
      auth.user,
      "Only sealed items can be opened",
    );
    if (item instanceof NextResponse) return item;

    const parsed = parseSealedSkuKey(item.skuKey);
    if (!parsed) {
      return NextResponse.json(
        { error: "Missing skuKey", reason: "missing_sku" },
        { status: 400 },
      );
    }

    const entries = loadSealedProductEntries(parsed.packId);
    const entry = entries.find((row) => row.slug === parsed.slug);
    if (!entry) {
      return NextResponse.json(
        { error: "Sealed catalogue entry not found", reason: "missing_sku" },
        { status: 404 },
      );
    }

    const plan = planSealedOpen({
      skuKey: item.skuKey,
      openedAt: item.openedAt,
      countsAsOwned: countsAsOwned(item),
      packId: parsed.packId,
      product: {
        behavior: entry.behavior,
        contentsKnown: entry.contentsKnown,
        printsArePreview: entry.containsPrintsIsPreview,
        lang: entry.lang,
        kind: entry.kind,
        name: entry.name,
        guaranteedPrints: entry.guaranteedPrints,
        guaranteedProducts: entry.guaranteedProducts,
        printKeys: entry.prints?.map((p) => p.printKey).filter(Boolean) as
          string[] | undefined,
        packsContained: entry.packsContained,
        cardsPerPack: entry.cardsPerPack,
        randomPoolScope: entry.randomPoolScope,
        structureUnits: entry.structureUnits,
      },
      titleForSku: (slug) => {
        const child = entries.find((row) => row.slug === slug);
        return child?.name?.trim() || slug;
      },
      ...(childBoosterSlug ? { childBoosterSlug } : {}),
      ...(packCount != null ? { packCount } : {}),
      ...(takeSealedCount != null ? { takeSealedCount } : {}),
    });

    if (!plan.ok) {
      return NextResponse.json(
        { error: "Cannot open this sealed item", reason: plan.reason },
        { status: 400 },
      );
    }

    const titles = await loadSealedPrintTitles(
      plan.children.flatMap((child) =>
        child.kind === "card" ? [child.printKey] : [],
      ),
      item.shelf.type,
      item.skuLanguage ?? item.language,
    );
    const children = plan.children.map((child) =>
      child.kind === "card"
        ? { ...child, name: titles.get(child.printKey) ?? child.name }
        : child,
    );

    const groupId = randomUUID();
    const openedAt = new Date();
    const reservedSlugs = new Set<string>();

    const result = await prisma.$transaction(async (tx) => {
      if (!(await claimSealedOpening(tx, item.id, openedAt))) return null;
      const openedEvent = buildPresenceEvent({
        from: item.presence,
        to: item.presence,
        kind: "opened",
        at: openedAt,
        extraSnapshot: {
          groupId,
          skuKey: item.skuKey,
          skuName: item.skuName,
          childCount: plan.children.length,
          createShell,
          composition: plan.children.map((child) =>
            child.kind === "card"
              ? { kind: "card", printKey: child.printKey }
              : { kind: "sealed", skuKey: child.skuKey },
          ),
        },
      });

      const openedRow = await tx.itemPresenceEvent.create({
        data: {
          itemId: item.id,
          at: openedEvent.at,
          fromPresence: openedEvent.fromPresence,
          toPresence: openedEvent.toPresence,
          reason: openedEvent.reason,
          kind: openedEvent.kind,
          snapshot: itemEventSnapshot(openedEvent.snapshot),
        },
      });

      const childIds = await createSealedChildren(tx, {
        parent: item,
        children: children,
        origin: "open",
        eventId: openedRow.id,
        groupId,
        at: openedAt,
        reservedSlugs,
      });

      let shellId: string | null = null;
      if (createShell) {
        const shellName = `${item.name}`.trim() || "Shell";
        const shellSlug = await allocateUniqueItemSlug(
          item.shelfId,
          `${shellName} shell`,
          { reserved: reservedSlugs },
        );
        reservedSlugs.add(shellSlug);
        const shell = await tx.item.create({
          data: {
            shelfId: item.shelfId,
            userId: item.userId,
            name: shellName,
            slug: shellSlug,
            condition: item.condition,
            kind: "shell",
            imageUrl: item.imageUrl,
            skuKey: item.skuKey,
            skuName: item.skuName,
            skuLanguage: item.skuLanguage,
            presence: "owned",
          },
        });
        shellId = shell.id;
        await tx.itemContainmentLink.create({
          data: {
            parentId: item.id,
            childId: shell.id,
            role: "shell",
            eventId: openedRow.id,
          },
        });
      }

      return { childIds, shellId, openedEventId: openedRow.id, groupId };
    });

    if (!result) {
      return NextResponse.json(
        { error: "Cannot open this sealed item", reason: "already_opened" },
        { status: 400 },
      );
    }

    const refreshed = await prisma.item.findUnique({
      where: { id: item.id },
      include: {
        shelf: true,
        metadata: {
          include: { attachments: true, authors: true, publishers: true },
        },
      },
    });

    return NextResponse.json({
      item: refreshed
        ? presentItemFromStorage(refreshed, { uiLocale })
        : { id: item.id },
      ...result,
      childCount: result.childIds.length,
      remainingSealed: plan.remainingSealed,
    });
  });
}
