/**
 * Déclaration groupée / rip unitaire — étape 6.
 *
 * L'utilisateur annonce les printKeys tirés (loterie honnête). Crée des
 * cartes liées au parent (`declared`), pose `openedAt` si besoin. Cohabite
 * avec une pile de boosters déjà matérialisée.
 */
import { NextRequest, NextResponse } from "next/server";

import { countsAsOwned } from "@/core/collect/itemAbsence";
import { buildPresenceEvent } from "@/core/collect/itemAbsence";
import { presentItemFromStorage } from "@/core/collect/present";
import { planSealedDeclare } from "@/core/collect/sealedOpen";
import { withRequestUiLocale } from "@/core/locale/serverPreference";
import { requireGuestOrHigher } from "@/lib/auth";
import {
  claimSealedOpening,
  createSealedChildren,
  itemEventSnapshot,
  loadSealedLifecycleItem,
  loadSealedPrintTitles,
} from "@/lib/collect/sealedLifecycle";
import { prisma } from "@/lib/db/prisma";
import { randomUUID } from "node:crypto";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ itemId: string }> },
) {
  return withRequestUiLocale(req, async (uiLocale) => {
    const auth = await requireGuestOrHigher(req);
    if (auth instanceof NextResponse) return auth;
    if (auth.user.role === "guest") {
      return NextResponse.json(
        { error: "Guests cannot declare sealed pulls" },
        { status: 403 },
      );
    }

    const { itemId: rawId } = await context.params;
    const shelfIdParam = req.nextUrl.searchParams.get("shelfId");
    const body = await req.json().catch(() => ({}));
    const rawPrints: unknown[] = Array.isArray(body?.prints) ? body.prints : [];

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

    const printsInput = rawPrints
      .map((row: unknown) => {
        if (!row || typeof row !== "object") return null;
        const rec = row as Record<string, unknown>;
        const printKey =
          typeof rec.printKey === "string" ? rec.printKey.trim() : "";
        if (!printKey) return null;
        return {
          printKey,
          name: typeof rec.name === "string" ? rec.name : null,
          language: typeof rec.language === "string" ? rec.language : null,
        };
      })
      .filter(
        (
          row,
        ): row is {
          printKey: string;
          name: string | null;
          language: string | null;
        } => row != null,
      );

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
