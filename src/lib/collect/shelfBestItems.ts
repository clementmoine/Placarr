import { bestRatingRatioFromFacts } from "@/core/collect/rating";
import { parseMetadataFactsJson } from "@/core/enrich/factsJson";
import { createTtlCache } from "@/lib/cache";
import { prisma } from "@/lib/db/prisma";
import type { ShelfBestItem } from "@/types/shelves";

/** Highest parseable rating ratio (0..1) across an item's rating facts, or -1. */
function bestRatingRatio(factsJson: string | null | undefined): number {
  return bestRatingRatioFromFacts(parseMetadataFactsJson(factsJson)) ?? -1;
}

/**
 * Attach each shelf's `bestItem` — the cover + background of its highest-rated
 * item that actually has a background to show. One extra query for the whole
 * list; ratings live in metadata.facts (JSON) so the pick happens in JS.
 */
async function computeBestByShelf(
  shelfIds: readonly string[],
): Promise<Map<string, ShelfBestItem>> {
  const items = await prisma.item.findMany({
    where: { shelfId: { in: [...shelfIds] } },
    select: {
      shelfId: true,
      imageUrl: true,
      backgroundImageUrl: true,
      metadata: {
        select: { imageUrl: true, heroImageUrl: true, facts: true },
      },
    },
  });

  const bestByShelf = new Map<string, ShelfBestItem & { ratio: number }>();
  for (const item of items) {
    const background =
      item.backgroundImageUrl ?? item.metadata?.heroImageUrl ?? null;
    const image = item.imageUrl ?? item.metadata?.imageUrl ?? null;
    if (!background && !image) continue;
    const ratio = bestRatingRatio(item.metadata?.facts);
    const current = bestByShelf.get(item.shelfId);
    if (!current || ratio > current.ratio) {
      bestByShelf.set(item.shelfId, {
        ratio,
        imageUrl: image,
        backgroundImageUrl: background,
      });
    }
  }

  const out = new Map<string, ShelfBestItem>();
  for (const [shelfId, best] of bestByShelf) {
    out.set(shelfId, {
      imageUrl: best.imageUrl,
      backgroundImageUrl: best.backgroundImageUrl,
    });
  }
  return out;
}

/**
 * Choix gardé en mémoire : il lit les faits de tous les objets des étagères
 * (22 Mo pour 4 500 objets le 19 décembre), alors que la liste des étagères
 * est relue à chaque visite. Une signature légère (nombre d'objets, dernière
 * modification d'un objet et d'une fiche) dit quand le recalculer.
 */
const bestCache = createTtlCache<Map<string, ShelfBestItem>>({
  ttlMs: 10 * 60_000,
  max: 32,
});

export function resetShelfBestItemsCache(): void {
  bestCache.clear();
}

async function shelvesSignature(shelfIds: readonly string[]): Promise<string> {
  const where = { shelfId: { in: [...shelfIds] } };
  const [items, metadata] = await Promise.all([
    prisma.item.aggregate({
      where,
      _count: { _all: true },
      _max: { updatedAt: true },
    }),
    prisma.metadata.aggregate({
      where: { items: { some: where } },
      _max: { updatedAt: true },
    }),
  ]);
  return [
    items._count._all,
    items._max.updatedAt?.getTime() ?? 0,
    metadata._max.updatedAt?.getTime() ?? 0,
  ].join(":");
}

/**
 * Attach each shelf's `bestItem` — the cover + background of its highest-rated
 * item that has an image to show.
 */
export async function withBestItems<T extends { id: string }>(
  shelves: T[],
): Promise<Array<T & { bestItem: ShelfBestItem | null }>> {
  if (shelves.length === 0) {
    return shelves.map((shelf) => ({ ...shelf, bestItem: null }));
  }
  const ids = [...new Set(shelves.map((shelf) => shelf.id))].sort();
  const key = `${ids.join(",")}|${await shelvesSignature(ids)}`;
  let best = bestCache.get(key);
  if (!best) {
    best = await computeBestByShelf(ids);
    bestCache.set(key, best);
  }
  return shelves.map((shelf) => ({
    ...shelf,
    bestItem: best.get(shelf.id) ?? null,
  }));
}
