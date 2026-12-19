/**
 * On-device sealed product embedding shards (full-frame DINOv2).
 * Separate IDB from card shards — same packId can publish both.
 */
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
import { searchEmbeddingShards } from "./embeddingShardSearch.client";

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

export function matchClientProductEmbeddings(
  query: Float32Array,
  packs: readonly ClientLoadedProductPack[],
  opts?: { limit?: number; maxDistance?: number },
): ClientProductHit[] {
  return searchEmbeddingShards(query, packs, {
    limit: opts?.limit ?? 5,
    maxDistance: opts?.maxDistance ?? 450,
    margin: 140,
    keyOf: (hit: ClientProductHit) => hit.productKey,
    toHit: (entry, distance, packId): ClientProductHit => ({
      productKey: entry.productKey,
      lang: entry.lang,
      slug: entry.slug,
      distance,
      artRel: entry.artRel,
      packId,
      method: "embed",
    }),
  });
}
