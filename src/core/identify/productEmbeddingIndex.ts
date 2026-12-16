/**
 * On-disk DINOv2 embedding index for sealed packshots.
 *
 * Sidecar JSON + Float32 LE matrix (`product-embedding-index.{json,f32}`).
 * Vectors are **full-frame** — never CARD_ART_BAND. Prefer over dHash when
 * present; caller still requires user confirm.
 * Mechanics shared with cards: {@link createEmbeddingIndexStore}.
 */
import { embedFullFrameBuffer } from "@/core/identify/cardEmbed";
import {
  createEmbeddingIndexStore,
  EMBED_LANG_TIE_EPS,
  type LoadedEmbeddingIndex,
} from "@/core/identify/embeddingIndexStore";
import {
  compactProductEmbeddingEntry,
  expandProductEmbeddingEntry,
  type ProductEmbeddingIndexEntry,
} from "@/core/identify/productEmbeddingEntry";
import {
  listProductVisualIndexPackIds,
  loadProductVisualIndex,
  productMatchFrom,
  type ProductVisualIndexEntry,
} from "@/core/identify/productVisualIndex";
import { PRODUCT_EMBED_SHARD_FILES } from "@/lib/packAssetUrls";

import { materializeDiskEmbeddingShard } from "./embeddingShardFiles";
import type { EmbeddingShardMeta } from "./embeddingShardMeta";

export type { ProductEmbeddingIndexEntry } from "@/core/identify/productEmbeddingEntry";

/** Always `"full"` — sealed products never use art-band crop. */
const FULL_FRAME: { cropMode: "full" } = { cropMode: "full" };

export type ProductEmbeddingIndexMeta =
  EmbeddingShardMeta<ProductEmbeddingIndexEntry> & typeof FULL_FRAME;

export type LoadedProductIndex = LoadedEmbeddingIndex<
  ProductEmbeddingIndexEntry,
  ProductEmbeddingIndexMeta
>;

const store = createEmbeddingIndexStore({
  files: {
    meta: PRODUCT_EMBED_SHARD_FILES.meta,
    f32: "product-embedding-index.f32",
    f16: PRODUCT_EMBED_SHARD_FILES.f16,
  },
  keyField: "productKey",
  extra: FULL_FRAME,
  compact: compactProductEmbeddingEntry,
  expand: expandProductEmbeddingEntry,
  entryFor: (
    row: ProductVisualIndexEntry,
    rowIndex: number,
  ): ProductEmbeddingIndexEntry => ({
    productKey: row.productKey,
    lang: row.lang,
    slug: row.slug,
    artRel: row.artRel,
    row: rowIndex,
    ...(row.fp ? { fp: row.fp } : {}),
  }),
  toMatch: productMatchFrom,
  encode: (raw) => embedFullFrameBuffer(raw),
  loadFaces: loadProductVisualIndex,
  listFacePackIds: listProductVisualIndexPackIds,
  labels: {
    build: "buildProductEmbeddingIndex",
    persist: "persistProductEmbeddingIndex",
  },
});

export const PRODUCT_EMBED_LANG_TIE_EPS = EMBED_LANG_TIE_EPS;

export const materializeProductEmbeddingIndex = materializeDiskEmbeddingShard<
  ProductEmbeddingIndexEntry,
  ProductEmbeddingIndexMeta
>;

export const productEmbeddingIndexMetaPath = store.metaPath;
export const productEmbeddingIndexBinPath = store.binPath;
export const productEmbeddingIndexF16Path = store.f16Path;
export const loadProductEmbeddingIndex = store.load;
export const listProductEmbeddingIndexPackIds = store.listPackIds;
export const dedupeByProductKey = store.dedupe;
export const matchProductEmbedding = store.match;
export const matchProductEmbeddingAcrossPacks = store.matchAcrossPacks;
export const partitionProductEmbeddingWork = store.partition;
export const persistProductEmbeddingIndex = store.persist;
export const buildProductEmbeddingIndex = store.build;
export const productEmbeddingEntriesEqual = store.entriesEqual;
export const productEmbeddingIndexesAvailable = store.available;
