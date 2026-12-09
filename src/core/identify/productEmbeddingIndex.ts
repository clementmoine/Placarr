/**
 * On-disk DINOv2 embedding index for sealed packshots.
 *
 * Sidecar JSON + Float32 LE matrix (`product-embedding-index.{json,f32}`).
 * Vectors are **full-frame** — never CARD_ART_BAND. Prefer over dHash when
 * present; caller still requires user confirm.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import {
  CARD_EMBED_DIM,
  CARD_EMBED_MODEL,
  cosineSimilarity,
  cosineToDistance,
  embedFullFrameBuffer,
} from "@/core/identify/cardEmbed";
import {
  shortlistPacksByCentroid,
  topKMilliDistances,
} from "@/core/identify/cardEmbeddingSearch";
import { partitionVisualEmbeddingWork } from "@/core/identify/visualIndexReuse";
import {
  buildEmbeddingWithCheckpoints,
  type EmbeddingCheckpointOptions,
} from "@/core/identify/embeddingCheckpoint";
import {
  compactProductEmbeddingEntry,
  expandProductEmbeddingEntry,
  type ProductEmbeddingIndexEntry,
} from "@/core/identify/productEmbeddingEntry";
import type {
  ProductVisualIndexEntry,
  ProductVisualMatch,
} from "@/core/identify/productVisualIndex";
import {
  listProductVisualIndexPackIds,
  loadProductVisualIndex,
} from "@/core/identify/productVisualIndex";
import { parseEmbeddingShardMeta } from "./embeddingShardMeta";
import {
  createDiskEmbeddingShardLoader,
  materializeDiskEmbeddingShard,
  writeEmbeddingShard,
} from "./embeddingShardFiles";
import { PRODUCT_EMBED_SHARD_FILES } from "@/lib/packAssetUrls";
import { packDataDir } from "@/lib/packPaths";

import { listPackIdsContaining } from "@/lib/packPaths";
export type {
  ProductEmbeddingIndexEntry,
  ProductEmbeddingIndexEntryWire,
} from "@/core/identify/productEmbeddingEntry";

export type ProductEmbeddingIndexMeta = {
  version: 1;
  packId: string;
  model: string;
  dim: number;
  /** Always `"full"` — sealed products never use art-band crop. */
  cropMode: "full";
  builtAt: string;
  entries: ProductEmbeddingIndexEntry[];
  centroid?: number[];
};

const META_NAME = PRODUCT_EMBED_SHARD_FILES.meta;
const BIN_NAME = "product-embedding-index.f32";
const BIN_F16_NAME = PRODUCT_EMBED_SHARD_FILES.f16;

export type LoadedProductIndex = {
  meta: ProductEmbeddingIndexMeta;
  matrix: Float32Array;
  mtimeMs: number;
  centroid: Float32Array;
  byRow: (ProductEmbeddingIndexEntry | undefined)[];
};

export function materializeProductEmbeddingIndex(partial: {
  meta: ProductEmbeddingIndexMeta;
  matrix: Float32Array;
  mtimeMs: number;
}): LoadedProductIndex {
  return materializeDiskEmbeddingShard(partial);
}

export function productEmbeddingIndexMetaPath(packId: string): string {
  return path.join(packDataDir(packId), META_NAME);
}

export function productEmbeddingIndexBinPath(packId: string): string {
  return path.join(packDataDir(packId), BIN_NAME);
}

export function productEmbeddingIndexF16Path(packId: string): string {
  return path.join(packDataDir(packId), BIN_F16_NAME);
}

const diskIndex = createDiskEmbeddingShardLoader<
  ProductEmbeddingIndexEntry,
  ProductEmbeddingIndexMeta,
  LoadedProductIndex
>({
  paths: (packId) => ({
    meta: productEmbeddingIndexMetaPath(packId),
    f32: productEmbeddingIndexBinPath(packId),
    f16: productEmbeddingIndexF16Path(packId),
  }),
  parseMeta(raw, packId) {
    const parsed = parseEmbeddingShardMeta(
      raw,
      {
        packId,
        model: CARD_EMBED_MODEL,
        dim: CARD_EMBED_DIM,
        cropMode: "full",
      },
      expandProductEmbeddingEntry,
    );
    return parsed && { ...parsed, cropMode: "full" };
  },
  materialize: materializeProductEmbeddingIndex,
});

export const loadProductEmbeddingIndex = diskIndex.load;

export function listProductEmbeddingIndexPackIds(): string[] {
  return listPackIdsContaining(META_NAME);
}

export const PRODUCT_EMBED_LANG_TIE_EPS = 25;

/** Keep best lang per productKey. */
export function dedupeByProductKey(
  rows: ProductVisualMatch[],
  preferLang?: string | null,
): ProductVisualMatch[] {
  const prefer = preferLang?.trim().toLowerCase() || null;
  const best = new Map<string, ProductVisualMatch>();
  for (const row of rows) {
    const prev = best.get(row.productKey);
    if (!prev) {
      best.set(row.productKey, row);
      continue;
    }
    if (row.distance < prev.distance) {
      if (
        prefer &&
        prev.lang === prefer &&
        row.lang !== prefer &&
        prev.distance - row.distance <= PRODUCT_EMBED_LANG_TIE_EPS
      ) {
        continue;
      }
      best.set(row.productKey, row);
      continue;
    }
    if (
      prefer &&
      row.lang === prefer &&
      prev.lang !== prefer &&
      row.distance - prev.distance <= PRODUCT_EMBED_LANG_TIE_EPS
    ) {
      best.set(row.productKey, row);
    }
  }
  return [...best.values()].sort(
    (a, b) =>
      a.distance - b.distance || a.productKey.localeCompare(b.productKey),
  );
}

function hitsToMatches(
  index: LoadedProductIndex,
  hits: { row: number; distance: number }[],
): ProductVisualMatch[] {
  const scored: ProductVisualMatch[] = [];
  for (const hit of hits) {
    const entry = index.byRow[hit.row] ?? index.meta.entries[hit.row];
    if (!entry) continue;
    scored.push({
      productKey: entry.productKey,
      lang: entry.lang,
      slug: entry.slug,
      distance: hit.distance,
      artRel: entry.artRel,
      packId: index.meta.packId,
    });
  }
  return scored;
}

/** Top‑k nearest by cosine; `distance` = milli-dissimilarity. */
export function matchProductEmbedding(
  query: Float32Array,
  index: LoadedProductIndex,
  opts?: {
    limit?: number;
    maxDistance?: number;
    minMargin?: number;
    preferLang?: string | null;
  },
): ProductVisualMatch[] {
  const limit = opts?.limit ?? 5;
  const maxDistance = opts?.maxDistance ?? 450;
  const minMargin = opts?.minMargin ?? 20;
  const hits = topKMilliDistances(
    query,
    index.matrix,
    index.meta.entries.length,
    {
      limit: Math.max(limit * 4, 16),
      maxDistance,
      dim: index.meta.dim || CARD_EMBED_DIM,
    },
  );
  const scored = hitsToMatches(index, hits);
  const top = dedupeByProductKey(scored, opts?.preferLang).slice(0, limit);
  if (top.length >= 2 && top[1]!.distance - top[0]!.distance < minMargin) {
    return top.map((row) => ({ ...row, ambiguous: true }));
  }
  return top;
}

/**
 * Multi-pack product embed: pack-centroid shortlist → exact scan survivors.
 */
export function matchProductEmbeddingAcrossPacks(
  query: Float32Array,
  opts?: {
    limit?: number;
    maxDistance?: number;
    minMargin?: number;
    packIds?: string[];
    preferLang?: string | null;
  },
): ProductVisualMatch[] {
  const packIds = opts?.packIds ?? listProductEmbeddingIndexPackIds();
  const limit = opts?.limit ?? 5;
  const maxDistance = opts?.maxDistance ?? 450;
  const loaded: LoadedProductIndex[] = [];
  for (const packId of packIds) {
    const index = loadProductEmbeddingIndex(packId);
    if (!index?.meta.entries.length) continue;
    loaded.push(index);
  }
  if (!loaded.length) return [];

  const shortlisted = shortlistPacksByCentroid(
    query,
    loaded.map((index) => ({
      packId: index.meta.packId,
      centroid: index.centroid,
      index,
    })),
    { minPacks: 6, margin: 140 },
  );
  const shortlistIds = new Set(shortlisted.map((p) => p.packId));

  const scanPack = (index: LoadedProductIndex): ProductVisualMatch[] =>
    matchProductEmbedding(query, index, {
      limit: Math.max(limit, 12),
      maxDistance,
      minMargin: 0,
      preferLang: opts?.preferLang,
    });

  const scored: ProductVisualMatch[] = [];
  for (const row of shortlisted) {
    scored.push(...scanPack(row.index));
  }

  if (!scored.length) {
    for (const index of loaded) {
      if (shortlistIds.has(index.meta.packId)) continue;
      scored.push(...scanPack(index));
    }
  }

  const top = dedupeByProductKey(scored, opts?.preferLang).slice(0, limit);
  const minMargin = opts?.minMargin ?? 20;
  if (top.length >= 2 && top[1]!.distance - top[0]!.distance < minMargin) {
    return top.map((row) => ({ ...row, ambiguous: true }));
  }
  return top.map(({ ambiguous: _a, ...row }) => row);
}

export function partitionProductEmbeddingWork(
  source: readonly ProductVisualIndexEntry[],
  existing: LoadedProductIndex | null,
  reuseExisting: boolean,
): {
  reuse: { row: ProductVisualIndexEntry; vec: Float32Array }[];
  todo: ProductVisualIndexEntry[];
} {
  if (!reuseExisting || !existing?.meta.entries.length) {
    return { reuse: [], todo: [...source] };
  }
  if (
    existing.meta.model !== CARD_EMBED_MODEL ||
    existing.meta.dim !== CARD_EMBED_DIM ||
    existing.meta.cropMode !== "full"
  ) {
    return { reuse: [], todo: [...source] };
  }
  return partitionVisualEmbeddingWork(
    source,
    existing.meta.entries,
    existing.matrix,
    CARD_EMBED_DIM,
    (row) => row.productKey,
    (entry) => entry.productKey,
  );
}

function entryFromProductVisual(
  row: ProductVisualIndexEntry,
  rowIndex: number,
): ProductEmbeddingIndexEntry {
  return {
    productKey: row.productKey,
    lang: row.lang,
    slug: row.slug,
    artRel: row.artRel,
    row: rowIndex,
    ...(row.fp ? { fp: row.fp } : {}),
  };
}

/**
 * Persist product embedding shards (json + f32 + f16). Atomic tmp→rename.
 */
export function persistProductEmbeddingIndex(
  packId: string,
  entries: readonly ProductEmbeddingIndexEntry[],
  vectors: readonly Float32Array[],
): ProductEmbeddingIndexMeta {
  const meta = writeEmbeddingShard({
    packId,
    model: CARD_EMBED_MODEL,
    dim: CARD_EMBED_DIM,
    files: {
      meta: productEmbeddingIndexMetaPath(packId),
      f32: productEmbeddingIndexBinPath(packId),
      f16: productEmbeddingIndexF16Path(packId),
    },
    entries,
    vectors,
    compact: compactProductEmbeddingEntry,
    extra: { cropMode: "full" },
    label: "persistProductEmbeddingIndex",
  });
  diskIndex.invalidate(packId);
  return meta;
}

/**
 * Build embedding matrix from an existing product visual index.
 * Uses {@link embedFullFrameBuffer} — never art-band crop.
 *
 * Mid-build checkpoints flush canonical shards for crash-resume.
 */
export async function buildProductEmbeddingIndex(
  opts: {
    packId: string;
    entries?: readonly ProductVisualIndexEntry[];
    limit?: number;
    reuseExisting?: boolean;
  } & EmbeddingCheckpointOptions,
): Promise<ProductEmbeddingIndexMeta> {
  const visual =
    opts.entries ?? loadProductVisualIndex(opts.packId)?.entries ?? [];
  const source = opts.limit != null ? visual.slice(0, opts.limit) : visual;
  if (!source.length) {
    throw new Error(
      `buildProductEmbeddingIndex: no visual index entries for ${opts.packId}`,
    );
  }

  const reuseExisting = opts.reuseExisting !== false;
  const prior = reuseExisting ? loadProductEmbeddingIndex(opts.packId) : null;
  const { reuse, todo } = partitionProductEmbeddingWork(
    source,
    prior,
    reuseExisting,
  );

  const packRoot = packDataDir(opts.packId);
  return buildEmbeddingWithCheckpoints({
    reuse,
    todo,
    dimension: CARD_EMBED_DIM,
    onProgress: opts.onProgress,
    onCheckpoint: opts.onCheckpoint,
    checkpointEvery: opts.checkpointEvery,
    priorMeta: prior?.meta,
    entryFor: entryFromProductVisual,
    entriesEqual: productEmbeddingEntriesEqual,
    persist: (entries, vectors) =>
      persistProductEmbeddingIndex(opts.packId, entries, vectors),
    emptyError: `buildProductEmbeddingIndex: zero embeddings for ${opts.packId}`,
    async encode(row) {
      const abs = path.join(packRoot, ...row.artRel.split("/"));
      if (!existsSync(abs)) return null;
      const raw = readFileSync(abs);
      return embedFullFrameBuffer(raw);
    },
  });
}

export function productEmbeddingEntriesEqual(
  a: readonly ProductEmbeddingIndexEntry[],
  b: readonly ProductEmbeddingIndexEntry[],
): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!;
    const y = b[i]!;
    if (
      x.productKey !== y.productKey ||
      x.lang !== y.lang ||
      x.artRel !== y.artRel ||
      x.row !== y.row ||
      x.fp !== y.fp
    ) {
      return false;
    }
  }
  return true;
}

export function productEmbeddingIndexesAvailable(packIds?: string[]): boolean {
  const ids = packIds?.length
    ? packIds
    : listProductEmbeddingIndexPackIds().length
      ? listProductEmbeddingIndexPackIds()
      : listProductVisualIndexPackIds();
  for (const id of ids) {
    if (loadProductEmbeddingIndex(id)?.meta.entries.length) return true;
  }
  return false;
}

/** Cosine distance helper for ad-hoc row scoring (tests / diagnostics). */
export function productRowDistance(
  query: Float32Array,
  index: LoadedProductIndex,
  row: number,
): number {
  const start = row * CARD_EMBED_DIM;
  const vec = index.matrix.subarray(start, start + CARD_EMBED_DIM);
  return cosineToDistance(cosineSimilarity(query, vec));
}
