/**
 * On-device sealed product embedding shards (full-frame DINOv2).
 * Separate IDB from card shards — same packId can publish both.
 */
import {
  computePackCentroid,
  shortlistPacksByCentroid,
  topKMilliDistances,
} from "@/core/identify/cardEmbeddingSearch";
import {
  expandProductEmbeddingEntry,
  type ProductEmbeddingIndexEntry,
} from "@/core/identify/productEmbeddingEntry";

import { PRODUCT_EMBED_SHARD_FILES } from "@/lib/packAssetUrls";
import {
  clientEmbedDim,
  clientEmbedModelId,
} from "@/lib/client/scan/cardEmbed.client";

import { parseEmbeddingShardMeta } from "@/core/identify/embeddingShardMeta";
import {
  createClientEmbeddingShardLoader,
  type ClientEmbeddingShard,
} from "./embeddingShardLoader.client";

export type ClientProductMeta = {
  version: 1;
  packId: string;
  model: string;
  dim: number;
  builtAt: string;
  cropMode?: "full";
  entries: ProductEmbeddingIndexEntry[];
  centroid?: number[];
};

export type ClientLoadedProductPack = ClientEmbeddingShard<ClientProductMeta>;

export type ClientProductHit = {
  productKey: string;
  lang: string;
  slug: string;
  distance: number;
  artRel: string;
  packId: string;
  method: "embed";
};

const memory = new Map<string, ClientLoadedProductPack>();

export function getResidentProductPack(
  packId: string,
): ClientLoadedProductPack | null {
  return memory.get(packId) ?? null;
}

export function residentProductPackIds(): string[] {
  return [...memory.keys()];
}

export function resetClientProductEmbeddingMemory(): void {
  memory.clear();
  shards.reset();
}

/** Tests: inject a resident product shard. */
export function admitProductShardForTests(
  meta: ClientProductMeta,
  matrix: Float32Array,
): ClientLoadedProductPack {
  const pack: ClientLoadedProductPack = {
    meta,
    matrix,
    centroid: computePackCentroid(matrix, meta.entries.length, meta.dim),
  };
  memory.set(meta.packId, pack);
  return pack;
}

const shards = createClientEmbeddingShardLoader<ClientProductMeta>({
  dbName: "placarr-product-embed-shards",
  files: PRODUCT_EMBED_SHARD_FILES,
  parseMeta: (raw, packId) =>
    parseEmbeddingShardMeta(
      raw,
      {
        packId,
        model: clientEmbedModelId(),
        dim: clientEmbedDim(),
        cropMode: "full",
        allowMissingCropMode: true,
      },
      expandProductEmbeddingEntry,
    ),
  getResident: getResidentProductPack,
  admit: (pack) => {
    memory.set(pack.meta.packId, pack);
  },
});

export const ensureProductPackResident = shards.ensure;
export const prefetchClientProductEmbeddingPacks = shards.prefetch;
export const prioritizeProductPack = shards.prioritize;

function dedupeProductKey(hits: ClientProductHit[]): ClientProductHit[] {
  const best = new Map<string, ClientProductHit>();
  for (const hit of hits) {
    const prev = best.get(hit.productKey);
    if (!prev || hit.distance < prev.distance) best.set(hit.productKey, hit);
  }
  return [...best.values()].sort((a, b) => a.distance - b.distance);
}

function hitsFromPack(
  query: Float32Array,
  pack: ClientLoadedProductPack,
  limit: number,
  maxDistance: number,
): ClientProductHit[] {
  const rows = pack.meta.entries.length;
  const top = topKMilliDistances(query, pack.matrix, rows, {
    limit,
    maxDistance,
    dim: pack.meta.dim || clientEmbedDim(),
  });
  const out: ClientProductHit[] = [];
  for (const h of top) {
    const entry =
      pack.meta.entries[h.row]?.row === h.row
        ? pack.meta.entries[h.row]
        : pack.meta.entries.find((entry) => entry.row === h.row);
    if (!entry) continue;
    out.push({
      productKey: entry.productKey,
      lang: entry.lang,
      slug: entry.slug,
      distance: h.distance,
      artRel: entry.artRel,
      packId: pack.meta.packId,
      method: "embed",
    });
  }
  return out;
}

export function matchClientProductEmbeddings(
  query: Float32Array,
  packs: readonly ClientLoadedProductPack[],
  opts?: { limit?: number; maxDistance?: number },
): ClientProductHit[] {
  const limit = opts?.limit ?? 5;
  const maxDistance = opts?.maxDistance ?? 450;
  if (!packs.length) return [];

  let active = [...packs];
  if (packs.length > 1) {
    const short = shortlistPacksByCentroid(
      query,
      packs.map((p) => ({ packId: p.meta.packId, centroid: p.centroid })),
      { minPacks: Math.min(4, packs.length), margin: 140 },
    );
    if (short.length) {
      const allow = new Set(short.map((s) => s.packId));
      active = packs.filter((p) => allow.has(p.meta.packId));
    }
  }

  const hits: ClientProductHit[] = [];
  for (const pack of active) {
    hits.push(...hitsFromPack(query, pack, limit * 2, maxDistance));
  }
  return dedupeProductKey(hits).slice(0, limit);
}
