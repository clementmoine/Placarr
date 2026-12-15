/**
 * Déclaration groupée / rip unitaire — étape 6.
 *
 * L'utilisateur annonce les printKeys tirés (loterie honnête). Crée des
 * cartes liées au parent (`declared`), pose `openedAt` si besoin. Cohabite
 * avec une pile de boosters déjà matérialisée.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { countsAsOwned } from "@/core/collect/itemAbsence";
import { buildPresenceEvent } from "@/core/collect/itemAbsence";
import { presentItemFromStorage } from "@/core/collect/present";
import { planSealedDeclare } from "@/core/collect/sealedOpen";
import { withRequestUiLocale } from "@/core/locale/serverPreference";
import { requireOwner } from "@/lib/auth";
import {
  claimSealedOpening,
  createSealedChildren,
  itemEventSnapshot,
  loadSealedLifecycleItem,
  loadSealedPrintTitles,
} from "@/lib/collect/sealedLifecycle";
import { prisma } from "@/lib/db/prisma";
import { readJsonBody } from "@/lib/http/requestBody";
import { randomUUID } from "node:crypto";

const declareBody = z.object({
  prints: z
    .array(
      z.object({
        printKey: z.string().trim(),
        name: z.string().nullish(),
        language: z.string().nullish(),
      }),
    )
    .nullish(),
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
        { error: "Guests cannot declare sealed pulls" },
        { status: 403 },
      );
    }

    const { itemId: rawId } = await context.params;
    const shelfIdParam = req.nextUrl.searchParams.get("shelfId");
    const body = await readJsonBody(req, declareBody, { allowEmpty: true });
    if (body instanceof NextResponse) return body;

    const item = await loadSealedLifecycleItem(
      rawId,
      shelfIdParam,
      auth.user,
      "Only sealed items can declare pulls",
    );
    if (item instanceof NextResponse) return item;
    if (!item.skuKey?.trim()) {
      return NextResponse.json(
        { error: "Missing skuKey", reason: "missing_sku" },
        { status: 400 },
      );
    }

    const printsInput = (body.prints ?? []).filter((row) => row.printKey);

    const titles = await loadSealedPrintTitles(
      printsInput.filter((row) => !row.name?.trim()).map((row) => row.printKey),
      item.shelf.type,
      item.skuLanguage ?? item.language,
    );

    const plan = planSealedDeclare({
      skuKey: item.skuKey,
      countsAsOwned: countsAsOwned(item),
      defaultLanguage: item.skuLanguage ?? item.language,
      prints: printsInput.map((row) => ({
        ...row,
        name: row.name?.trim() || titles.get(row.printKey) || row.printKey,
      })),
    });

    if (!plan.ok) {
      return NextResponse.json(
        { error: "Cannot declare pulls", reason: plan.reason },
        { status: 400 },
      );
    }

    const groupId = randomUUID();
    const at = new Date();
    const reservedSlugs = new Set<string>();
    const wasOpened = Boolean(item.openedAt);

    const result = await prisma.$transaction(async (tx) => {
      const firstOpening =
        !wasOpened && (await claimSealedOpening(tx, item.id, at));
      const declaredEvent = buildPresenceEvent({
        from: item.presence,
        to: item.presence,
        kind: "declared",
        at,
        extraSnapshot: {
          groupId,
          skuKey: item.skuKey,
          skuName: item.skuName,
          childCount: plan.children.length,
          printKeys: plan.children.map((c) => c.printKey),
        },
      });
      const declaredRow = await tx.itemPresenceEvent.create({
        data: {
          itemId: item.id,
          at: declaredEvent.at,
          fromPresence: declaredEvent.fromPresence,
          toPresence: declaredEvent.toPresence,
          reason: declaredEvent.reason,
          kind: declaredEvent.kind,
          snapshot: itemEventSnapshot(declaredEvent.snapshot),
        },
      });

      if (firstOpening) {
        await tx.itemPresenceEvent.create({
          data: {
            itemId: item.id,
            at,
            fromPresence: item.presence,
            toPresence: item.presence,
            reason: null,
            kind: "opened",
            snapshot: itemEventSnapshot({
              groupId,
              skuKey: item.skuKey,
              via: "declare",
            }),
          },
        });
      }

      const childIds = await createSealedChildren(tx, {
        parent: item,
        children: plan.children,
        origin: "declare",
        eventId: declaredRow.id,
        groupId,
        at: at,
        reservedSlugs,
      });

      return { childIds, declaredEventId: declaredRow.id, groupId };
    });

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
    });
  });
}
