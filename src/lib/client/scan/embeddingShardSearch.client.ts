/**
 * Recherche dans les index visuels gardés par le navigateur (cartes et
 * produits) : présélection des packs par centroïde dès qu'il y en a deux,
 * plus proches voisins dans chaque pack retenu, puis un seul résultat par
 * clé (le plus proche). Chaque index déclare sa marge, sa clé et la forme
 * de son résultat.
 */
import {
  shortlistPacksByCentroid,
  topKMilliDistances,
  type EmbeddingMatrix,
} from "@/core/identify/cardEmbeddingSearch";
import { clientEmbedDim } from "@/lib/client/scan/cardEmbed.client";

type SearchablePack<Entry extends { row: number }> = {
  meta: { packId: string; dim: number; entries: readonly Entry[] };
  matrix: EmbeddingMatrix;
  centroid: Float32Array;
};

/** Entrée de la ligne `row` : à sa place d'ordinaire, sinon cherchée. */
function entryAt<Entry extends { row: number }>(
  entries: readonly Entry[],
  row: number,
): Entry | undefined {
  return entries[row]?.row === row
    ? entries[row]
    : entries.find((entry) => entry.row === row);
}

/** Les plus proches d'abord, un seul par clé. */
export function bestPerKey<Hit extends { distance: number }>(
  hits: readonly Hit[],
  keyOf: (hit: Hit) => string,
): Hit[] {
  const seen = new Set<string>();
  const out: Hit[] = [];
  for (const hit of [...hits].sort((a, b) => a.distance - b.distance)) {
    const key = keyOf(hit);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(hit);
  }
  return out;
}

export function searchEmbeddingShards<
  Entry extends { row: number },
  Hit extends { distance: number },
>(
  query: Float32Array,
  packs: readonly SearchablePack<Entry>[],
  opts: {
    limit: number;
    maxDistance: number;
    /** Marge de présélection par centroïde (milli). */
    margin: number;
    keyOf: (hit: Hit) => string;
    toHit: (entry: Entry, distance: number, packId: string) => Hit;
  },
): Hit[] {
  if (!packs.length) return [];
  let active = [...packs];
  if (packs.length > 1) {
    const short = shortlistPacksByCentroid(
      query,
      packs.map((pack) => ({
        packId: pack.meta.packId,
        centroid: pack.centroid,
      })),
      { minPacks: Math.min(4, packs.length), margin: opts.margin },
    );
    if (short.length) {
      const allow = new Set(short.map((s) => s.packId));
      active = packs.filter((pack) => allow.has(pack.meta.packId));
    }
  }

  const hits: Hit[] = [];
  for (const pack of active) {
    const top = topKMilliDistances(
      query,
      pack.matrix,
      pack.meta.entries.length,
      {
        limit: opts.limit * 2,
        maxDistance: opts.maxDistance,
        dim: pack.meta.dim || clientEmbedDim(),
      },
    );
    for (const { row, distance } of top) {
      const entry = entryAt(pack.meta.entries, row);
      if (entry) hits.push(opts.toHit(entry, distance, pack.meta.packId));
    }
  }
  return bestPerKey(hits, opts.keyOf).slice(0, opts.limit);
}
