/**
 * What the phone needs to know about every on-device shard *before*
 * downloading any of them: size, freshness and the pack centroid.
 *
 * With centroids in hand the client can shortlist packs for a query it has
 * already embedded, pull only those shards, and answer from the server for
 * anything not yet resident — instead of downloading 100 MB on camera open.
 */
import { statSync } from "node:fs";

import {
  cardEmbeddingIndexF16Path,
  listCardEmbeddingIndexPackIds,
  loadCardEmbeddingIndex,
} from "@/core/identify/cardEmbeddingIndex";
import {
  listProductEmbeddingIndexPackIds,
  loadProductEmbeddingIndex,
  productEmbeddingIndexF16Path,
} from "@/core/identify/productEmbeddingIndex";

export type ClientPackManifestEntry = {
  packId: string;
  /** Vector count. */
  entries: number;
  dim: number;
  builtAt: string;
  /** Size of the f16 shard on the wire, bytes. */
  bytesF16: number;
  /** L2 centroid, rounded to 4 decimals (≈ 3 KB per pack). */
  centroid: number[];
};

/** Smallest first: cheap packs become resident while the big ones stream. */
export function orderManifestForPrefetch<T extends { bytesF16: number }>(
  packs: readonly T[],
): T[] {
  return [...packs].sort((a, b) => a.bytesF16 - b.bytesF16);
}

function buildManifest(
  packIds: readonly string[],
  loadIndex: typeof loadCardEmbeddingIndex | typeof loadProductEmbeddingIndex,
  halfPath: (packId: string) => string,
): ClientPackManifestEntry[] {
  const out: ClientPackManifestEntry[] = [];
  for (const packId of packIds) {
    const index = loadIndex(packId);
    if (!index?.meta.entries.length) continue;
    const bytesF16 = statSync(halfPath(packId), {
      throwIfNoEntry: false,
    })?.size;
    if (bytesF16 !== index.meta.entries.length * index.meta.dim * 2) continue;
    out.push({
      packId,
      entries: index.meta.entries.length,
      dim: index.meta.dim,
      builtAt: index.meta.builtAt,
      bytesF16,
      centroid: Array.from(index.centroid, (v) => Math.round(v * 1e4) / 1e4),
    });
  }
  return orderManifestForPrefetch(out);
}

export function buildClientPackManifest(): ClientPackManifestEntry[] {
  return buildManifest(
    listCardEmbeddingIndexPackIds(),
    loadCardEmbeddingIndex,
    cardEmbeddingIndexF16Path,
  );
}

/** Sealed packshot shards — same shape as card packs, separate list. */
export function buildClientProductPackManifest(): ClientPackManifestEntry[] {
  return buildManifest(
    listProductEmbeddingIndexPackIds(),
    loadProductEmbeddingIndex,
    productEmbeddingIndexF16Path,
  );
}
