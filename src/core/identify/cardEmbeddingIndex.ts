/**
 * On-disk DINOv2 embedding index for a catalogue dataPack.
 *
 * Sidecar JSON + Float32 LE matrix (`card-embedding-index.{json,f32}`).
 * Prefer this over dHash when present; caller still requires user confirm.
 * Mechanics shared with sealed products: {@link createEmbeddingIndexStore}.
 */
import { extractCardArtBand } from "@/core/enrich/media/imageAssets";
import {
  CARD_EMBED_DIM,
  cosineSimilarity,
  cosineToDistance,
  embedArtBandBuffer,
} from "@/core/identify/cardEmbed";
import {
  compactEmbeddingEntry,
  expandEmbeddingEntry,
  type CardEmbeddingIndexEntry,
} from "@/core/identify/cardEmbeddingEntry";
import {
  cardMatchFrom,
  listCardVisualIndexPackIds,
  loadCardVisualIndex,
  type CardVisualIndexEntry,
  type CardVisualMatch,
} from "@/core/identify/cardVisualIndex";
import type { CollectorNumberHint } from "@/core/identify/collectorNumberHint";
import { printKeyMatchesCollectorHint } from "@/core/identify/collectorNumberHint";
import {
  createEmbeddingIndexStore,
  EMBED_LANG_TIE_EPS,
  type LoadedEmbeddingIndex,
} from "@/core/identify/embeddingIndexStore";
import { CARD_EMBED_SHARD_FILES } from "@/lib/packAssetUrls";

import { materializeDiskEmbeddingShard } from "./embeddingShardFiles";
import type { EmbeddingShardMeta } from "./embeddingShardMeta";

export type { CardEmbeddingIndexEntry } from "@/core/identify/cardEmbeddingEntry";
export { EMBED_LANG_TIE_EPS };

export type CardEmbeddingIndexMeta =
  EmbeddingShardMeta<CardEmbeddingIndexEntry>;

export type LoadedIndex = LoadedEmbeddingIndex<
  CardEmbeddingIndexEntry,
  CardEmbeddingIndexMeta
>;

const store = createEmbeddingIndexStore({
  files: {
    meta: CARD_EMBED_SHARD_FILES.meta,
    f32: "card-embedding-index.f32",
    /** Half-precision matrix for on-device IndexedDB shards (same vectors). */
    f16: CARD_EMBED_SHARD_FILES.f16,
  },
  keyField: "printKey",
  extra: {},
  compact: compactEmbeddingEntry,
  expand: expandEmbeddingEntry,
  entryFor: (
    row: CardVisualIndexEntry,
    rowIndex: number,
  ): CardEmbeddingIndexEntry => ({
    printKey: row.printKey,
    lang: row.lang,
    set: row.set,
    card: row.card,
    artRel: row.artRel,
    row: rowIndex,
    ...(row.fp ? { fp: row.fp } : {}),
  }),
  toMatch: cardMatchFrom,
  async encode(raw) {
    const band = await extractCardArtBand(raw);
    return band ? embedArtBandBuffer(band) : null;
  },
  loadFaces: loadCardVisualIndex,
  listFacePackIds: listCardVisualIndexPackIds,
  labels: {
    build: "buildCardEmbeddingIndex",
    persist: "persistCardEmbeddingIndex",
  },
});

/** Fill centroid/byRow for disk loads and unit fixtures. */
export const materializeEmbeddingIndex = materializeDiskEmbeddingShard<
  CardEmbeddingIndexEntry,
  CardEmbeddingIndexMeta
>;

export const cardEmbeddingIndexMetaPath = store.metaPath;
export const cardEmbeddingIndexBinPath = store.binPath;
export const cardEmbeddingIndexF16Path = store.f16Path;
export const loadCardEmbeddingIndex = store.load;
export const listCardEmbeddingIndexPackIds = store.listPackIds;
export const dedupeByPrintKey = store.dedupe;
export const matchCardEmbedding = store.match;
export const matchCardEmbeddingAcrossPacks = store.matchAcrossPacks;
export const partitionEmbeddingWork = store.partition;
export const persistCardEmbeddingIndex = store.persist;
export const buildCardEmbeddingIndex = store.build;
export const embeddingEntriesEqual = store.entriesEqual;
export const embeddingIndexesAvailable = store.available;

function rowVector(matrix: Float32Array, row: number): Float32Array {
  const start = row * CARD_EMBED_DIM;
  return matrix.subarray(start, start + CARD_EMBED_DIM);
}

/**
 * Score only catalogue rows that match an OCR collector hint.
 * Break-glass when global embed nearest is the wrong game (soft live crops).
 * When the hint carries a set (`107/204 • FR • 2`), require set+number so
 * bare card-number collisions across games do not flood the shortlist.
 */
export function matchCardEmbeddingByCollectorHint(
  query: Float32Array,
  hint: CollectorNumberHint,
  opts?: {
    limit?: number;
    maxDistance?: number;
    packIds?: string[];
    preferLang?: string | null;
  },
): CardVisualMatch[] {
  const packIds = opts?.packIds ?? listCardEmbeddingIndexPackIds();
  const limit = opts?.limit ?? 5;
  const maxDistance = opts?.maxDistance ?? 320;
  const requireSet = Boolean(hint.set);
  const scored: CardVisualMatch[] = [];
  for (const packId of packIds) {
    const index = loadCardEmbeddingIndex(packId);
    if (!index?.meta.entries.length) continue;
    for (const entry of index.meta.entries) {
      if (
        !printKeyMatchesCollectorHint(entry.printKey, hint, entry.card, {
          requireSet,
        })
      ) {
        continue;
      }
      const cos = cosineSimilarity(query, rowVector(index.matrix, entry.row));
      const distance = cosineToDistance(cos);
      if (distance > maxDistance) continue;
      scored.push(cardMatchFrom(entry, distance, index.meta.packId));
    }
  }
  return dedupeByPrintKey(scored, opts?.preferLang).slice(0, limit);
}
