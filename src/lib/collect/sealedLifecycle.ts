import { Prisma } from "@/generated/prisma/client";
import { NextResponse } from "next/server";
import { allocatePurchasePriceCents } from "@/core/collect/costBasis";
import { buildPresenceEvent } from "@/core/collect/itemAbsence";
import type { SealedOpenChildPlan } from "@/core/collect/sealedOpen";
import { lookupPrintCandidate } from "@/core/identify/printSearch";
import { prisma } from "@/lib/db/prisma";
import { allocateUniqueItemSlug } from "@/lib/routing/itemSlug";
import { resolveItemId } from "@/lib/routing/resolveIds";
import { canWriteOwnedRow } from "@/lib/auth/collectionOwner";

export async function loadSealedLifecycleItem(
  rawId: string,
  shelfId: string | null,
  user: { id: string; role?: string | null },
  notSealedError: string,
) {
  const resolvedId = await resolveItemId(rawId, shelfId, user.id);
  const item = await prisma.item.findUnique({
    where: { id: resolvedId },
    include: { shelf: true },
  });
  if (!item) {
    return NextResponse.json({ error: "Item not found" }, { status: 404 });
  }
  if (!canWriteOwnedRow(user, item.userId)) {
    return NextResponse.json({ error: "Access denied" }, { status: 403 });
  }
  if (item.kind !== "sealed") {
    return NextResponse.json(
      { error: notSealedError, reason: "not_sealed" },
      { status: 400 },
    );
  }
  return item;
}

export function itemEventSnapshot(
  snap: Record<string, unknown> | null,
): Prisma.InputJsonValue | typeof Prisma.JsonNull {
  return snap == null ? Prisma.JsonNull : (snap as Prisma.InputJsonValue);
}

export async function loadSealedPrintTitles(
  printKeys: readonly string[],
  shelfType: Parameters<typeof lookupPrintCandidate>[1],
  language: string | null,
) {
  const keys = [...new Set(printKeys)].slice(0, 80);
  const titles = new Map<string, string>();
  await Promise.all(
    keys.map(async (printKey) => {
      try {
        const hit = await lookupPrintCandidate(printKey, shelfType, {
          language: language ?? undefined,
        });
        const title = hit?.title?.trim();
        if (title) titles.set(printKey, title);
      } catch {
        // The reference is still usable as a title.
      }
    }),
  );
  return titles;
}

export async function claimSealedOpening(
  tx: Prisma.TransactionClient,
  id: string,
  at: Date,
): Promise<boolean> {
  const updated = await tx.item.updateMany({
    where: { id, openedAt: null },
    data: { openedAt: at },
  });
  return updated.count === 1;
}

export async function createSealedChildren(
  tx: Prisma.TransactionClient,
  {
    parent,
    children,
    origin,
    eventId,
    groupId,
    at,
    reservedSlugs,
  }: {
    parent: {
      id: string;
      shelfId: string;
      userId: string;
      purchasePriceCents: number | null;
      purchasedAt: Date | null;
    };
    children: readonly SealedOpenChildPlan[];
    origin: "open" | "declare";
    eventId: string;
    groupId: string;
    at: Date;
    reservedSlugs: Set<string>;
  },
): Promise<string[]> {
  const childIds: string[] = [];
  const costShares = allocatePurchasePriceCents({
    parentPriceCents: parent.purchasePriceCents,
    childCount: children.length,
  });
  for (const [index, child] of children.entries()) {
    const share = costShares[index] ?? null;
    const slug = await allocateUniqueItemSlug(parent.shelfId, child.name, {
      reserved: reservedSlugs,
      print:
        child.kind === "card"
          ? { printKey: child.printKey, language: child.language }
          : undefined,
    });
    reservedSlugs.add(slug);

    const created = await tx.item.create({
      data: {
        shelfId: parent.shelfId,
        userId: parent.userId,
        name: child.name,
        slug,
        condition: "new",
        kind: child.kind,
        ...(child.kind === "card"
          ? { printKey: child.printKey }
          : {
              skuKey: child.skuKey,
              skuName: child.name,
              skuLanguage: child.language,
            }),
        language: child.language,
        presence: "owned",
        purchasePriceCents: share,
        purchasedAt: parent.purchasedAt ?? at,
      },
    });
    childIds.push(created.id);

    const event = buildPresenceEvent({
      from: "owned",
      to: "owned",
      kind: origin === "open" ? "materialized" : "declared",
      at,
      extraSnapshot: {
        groupId,
        parentId: parent.id,
        ...(origin === "open"
          ? { openedEventId: eventId }
          : { declaredEventId: eventId }),
        ...(child.kind === "card"
          ? { printKey: child.printKey }
          : { skuKey: child.skuKey }),
        purchasePriceCents: share,
        parentPurchasePriceCents: parent.purchasePriceCents,
      },
    });
    const row = await tx.itemPresenceEvent.create({
      data: {
        itemId: created.id,
        at: event.at,
        fromPresence: event.fromPresence,
        toPresence: event.toPresence,
        reason: event.reason,
        kind: event.kind,
        snapshot: itemEventSnapshot(event.snapshot),
      },
    });
    await tx.itemContainmentLink.create({
      data: {
        parentId: parent.id,
        childId: created.id,
        role: "content",
        eventId: row.id,
      },
    });
  }
  return childIds;
}
