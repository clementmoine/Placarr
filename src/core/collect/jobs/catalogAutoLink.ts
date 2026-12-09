/**
 * Après une Sync catalogue : rattacher au catalogue les items qui n'y sont pas
 * encore reliés (backlog P0 §5). Les décisions sont dans `../catalogLink.ts` ;
 * ici la lecture des candidats, l'écriture des liens et leur annulation.
 *
 * Portée d'une Sync = les étagères de son pack (`Shelf.dataPack`), ou, sans
 * pack déclaré, celles d'un type que le provider sert. Core ne nomme aucun
 * provider : il reçoit l'id de celui qui vient de tourner.
 */
import type { Prisma, Type } from "@/generated/prisma/browser";

import { getCatalogProviderModule } from "@/core/catalog/catalog";
import {
  catalogLinkItemPatch,
  decideCatalogLink,
  parseCatalogIdentitySnapshot,
  type CatalogIdentitySnapshot,
  type CatalogLinkTarget,
} from "@/core/collect/catalogLink";
import { parseSealedSkuKey } from "@/core/collect/sealedOpen";
import { enqueueSoftCatalogRefresh } from "@/core/collect/jobs/printCatalogPropagate";
import { resolveSealedSkuByBarcode } from "@/core/identify/resolveSealedSkuByBarcode";
import { searchPrintCandidates } from "@/core/identify/printSearch";
import { loadSealedProductEntries } from "@/lib/collect/sealedProductsLoad";
import { prisma } from "@/lib/db/prisma";
import { createLog } from "@/lib/log";

const catalogAutoLinkLog = createLog("catalogAutoLink");

/** Même plafond doux que la propagation : une Sync ne doit pas inonder le worker. */
export const CATALOG_AUTO_LINK_LIMIT = 500;
const TITLE_SEARCH_LIMIT = 20;

/** Statuts qui interdisent de reproposer ou de relier la même cible. */
const BLOCKING_STATUSES = ["rejected", "reverted"];

export type CatalogAutoLinkResult = { linked: number; proposed: number };

const identitySelect = {
  kind: true,
  printKey: true,
  skuKey: true,
  skuName: true,
  setCode: true,
} as const;

function snapshotOf(item: {
  kind: string;
  printKey: string | null;
  skuKey: string | null;
  skuName: string | null;
  setCode: string | null;
}): CatalogIdentitySnapshot {
  return {
    kind: item.kind,
    printKey: item.printKey,
    skuKey: item.skuKey,
    skuName: item.skuName,
    setCode: item.setCode,
  };
}

function describeSealed(productKey: string, packId: string) {
  const slug = parseSealedSkuKey(productKey)?.slug;
  const entry = slug
    ? loadSealedProductEntries(packId).find((row) => row.slug === slug)
    : null;
  return {
    title: entry?.name?.trim() || null,
    imageUrl: entry?.image?.trim() || null,
  };
}

function targetColumns(target: CatalogLinkTarget) {
  return {
    targetKind: target.kind,
    targetKey: target.key,
    providerId: target.kind === "print" ? target.providerId : null,
    packId: target.kind === "sealed" ? target.packId : null,
    title: target.title,
    reference: target.kind === "print" ? target.reference : null,
    imageUrl: target.imageUrl,
  };
}

export async function runCatalogAutoLink(input: {
  providerId: string;
  limit?: number;
}): Promise<CatalogAutoLinkResult> {
  const mdl = getCatalogProviderModule(input.providerId);
  const dataPack = mdl?.catalog?.dataPack?.trim();
  if (!mdl || !dataPack) return { linked: 0, proposed: 0 };
  const types = mdl.info.types as Type[];
  const limit = Math.max(
    1,
    Math.min(input.limit ?? CATALOG_AUTO_LINK_LIMIT, 2000),
  );

  const items = await prisma.item.findMany({
    where: {
      printKey: null,
      skuKey: null,
      kind: { not: "shell" },
      shelf: {
        OR: [{ dataPack }, { dataPack: null, type: { in: types } }],
      },
    },
    select: {
      id: true,
      name: true,
      barcode: true,
      language: true,
      ...identitySelect,
      shelf: { select: { type: true, name: true } },
      catalogLinks: { select: { targetKey: true, status: true } },
    },
    orderBy: { updatedAt: "asc" },
    take: limit,
  });

  const result: CatalogAutoLinkResult = { linked: 0, proposed: 0 };
  const canSearchTitles = typeof mdl.searchPrints === "function";

  for (const item of items) {
    try {
      const blockedKeys = new Set(
        item.catalogLinks
          .filter((link) => BLOCKING_STATUSES.includes(link.status))
          .map((link) => link.targetKey),
      );
      const known = new Set(item.catalogLinks.map((link) => link.targetKey));
      const barcode = item.barcode?.trim();
      const sealedByBarcode = barcode
        ? resolveSealedSkuByBarcode(barcode)
        : null;
      const titleCandidates =
        canSearchTitles && item.name.trim()
          ? await searchPrintCandidates(item.name, item.shelf.type, {
              providerId: input.providerId,
              language: item.language,
              limit: TITLE_SEARCH_LIMIT,
            })
          : [];

      const decision = decideCatalogLink({
        itemName: item.name,
        itemLanguage: item.language,
        sealedByBarcode,
        sealedPackId: dataPack,
        titleCandidates,
        blockedKeys,
        describeSealed,
      });

      if (decision.action === "link") {
        await applyCatalogLink({
          itemId: item.id,
          current: snapshotOf(item),
          target: decision.target,
          method: decision.method,
        });
        await enqueueSoftCatalogRefresh(
          { itemId: item.id, lookupQuery: item.name, barcode: item.barcode },
          item.shelf,
        );
        result.linked += 1;
      } else if (decision.action === "propose") {
        const fresh = decision.targets.filter((t) => !known.has(t.key));
        if (fresh.length === 0) continue;
        await prisma.itemCatalogLink.createMany({
          data: fresh.map((target) => ({
            itemId: item.id,
            status: "proposed",
            method: decision.method,
            ...targetColumns(target),
          })),
          skipDuplicates: true,
        });
        result.proposed += fresh.length;
      }
    } catch (error) {
      catalogAutoLinkLog.error(`failed for ${item.id}:`, error);
    }
  }
  return result;
}

/** Écrit l'identité catalogue sur l'item et trace le lien (avec l'état d'avant). */
async function applyCatalogLink(input: {
  itemId: string;
  current: CatalogIdentitySnapshot;
  target: CatalogLinkTarget;
  method: string;
  linkId?: string;
}): Promise<void> {
  const patch = catalogLinkItemPatch(input.current, input.target);
  const now = new Date();
  const linkData = {
    status: "linked",
    method: input.method,
    previous: JSON.stringify(input.current),
    decidedAt: now,
  };
  await prisma.$transaction([
    prisma.item.update({
      where: { id: input.itemId },
      data: patch as Prisma.ItemUpdateInput,
    }),
    input.linkId
      ? prisma.itemCatalogLink.update({
          where: { id: input.linkId },
          data: linkData,
        })
      : prisma.itemCatalogLink.upsert({
          where: {
            itemId_targetKey: {
              itemId: input.itemId,
              targetKey: input.target.key,
            },
          },
          create: {
            itemId: input.itemId,
            ...targetColumns(input.target),
            ...linkData,
          },
          update: linkData,
        }),
  ]);
}

export class CatalogLinkActionError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

function targetFromRow(row: {
  targetKind: string;
  targetKey: string;
  providerId: string | null;
  packId: string | null;
  title: string | null;
  reference: string | null;
  imageUrl: string | null;
}): CatalogLinkTarget {
  if (row.targetKind === "sealed") {
    return {
      kind: "sealed",
      key: row.targetKey,
      packId: row.packId ?? parseSealedSkuKey(row.targetKey)?.packId ?? "",
      title: row.title,
      imageUrl: row.imageUrl,
    };
  }
  return {
    kind: "print",
    key: row.targetKey,
    providerId: row.providerId,
    title: row.title ?? "",
    reference: row.reference,
    imageUrl: row.imageUrl,
    setCode: null,
  };
}

/**
 * Décision de l'utilisateur depuis la fiche : accepter / refuser une
 * proposition, annuler un lien (restaure l'identité d'avant le lien).
 */
export async function decideItemCatalogLink(input: {
  itemId: string;
  linkId: string;
  action: "accept" | "reject" | "revert";
}): Promise<void> {
  const link = await prisma.itemCatalogLink.findUnique({
    where: { id: input.linkId },
  });
  if (!link || link.itemId !== input.itemId) {
    throw new CatalogLinkActionError("Link not found", 404);
  }
  const item = await prisma.item.findUnique({
    where: { id: input.itemId },
    select: {
      id: true,
      name: true,
      barcode: true,
      ...identitySelect,
      shelf: { select: { type: true, name: true } },
    },
  });
  if (!item) throw new CatalogLinkActionError("Item not found", 404);

  if (input.action === "reject") {
    if (link.status !== "proposed") {
      throw new CatalogLinkActionError("Only a proposal can be rejected", 409);
    }
    await prisma.itemCatalogLink.update({
      where: { id: link.id },
      data: { status: "rejected", decidedAt: new Date() },
    });
    return;
  }

  if (input.action === "accept") {
    if (link.status !== "proposed") {
      throw new CatalogLinkActionError("Only a proposal can be accepted", 409);
    }
    if (item.printKey || item.skuKey) {
      throw new CatalogLinkActionError(
        "Item is already linked to the catalogue",
        409,
      );
    }
    await applyCatalogLink({
      itemId: item.id,
      current: snapshotOf(item),
      target: targetFromRow(link),
      method: link.method,
      linkId: link.id,
    });
    // Les autres propositions pour cet item n'ont plus d'objet.
    await prisma.itemCatalogLink.updateMany({
      where: { itemId: item.id, status: "proposed", id: { not: link.id } },
      data: { status: "rejected", decidedAt: new Date() },
    });
    await enqueueSoftCatalogRefresh(
      { itemId: item.id, lookupQuery: item.name, barcode: item.barcode },
      item.shelf,
    );
    return;
  }

  if (link.status !== "linked") {
    throw new CatalogLinkActionError("Only a link can be undone", 409);
  }
  const previous = parseCatalogIdentitySnapshot(link.previous);
  if (!previous) {
    throw new CatalogLinkActionError("No previous state to restore", 409);
  }
  await prisma.$transaction([
    prisma.item.update({
      where: { id: item.id },
      data: previous as Prisma.ItemUpdateInput,
    }),
    prisma.itemCatalogLink.update({
      where: { id: link.id },
      data: { status: "reverted", decidedAt: new Date() },
    }),
  ]);
}
