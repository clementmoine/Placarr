/**
 * On-disk DINOv2 embedding index for a catalogue dataPack.
 *
 * Sidecar JSON + Float32 LE matrix (`card-embedding-index.{json,f32}`).
 * Prefer this over dHash when present; caller still requires user confirm.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { extractCardArtBand } from "@/core/enrich/media/imageAssets";
import {
  CARD_EMBED_DIM,
  CARD_EMBED_MODEL,
  cosineSimilarity,
  cosineToDistance,
  embedArtBandBuffer,
} from "@/core/identify/cardEmbed";
import {
  shortlistPacksByCentroid,
  topKMilliDistances,
} from "@/core/identify/cardEmbeddingSearch";
import type { CollectorNumberHint } from "@/core/identify/collectorNumberHint";
import { printKeyMatchesCollectorHint } from "@/core/identify/collectorNumberHint";
import type {
  CardVisualIndexEntry,
  CardVisualMatch,
} from "@/core/identify/cardVisualIndex";
import {
  listCardVisualIndexPackIds,
  loadCardVisualIndex,
} from "@/core/identify/cardVisualIndex";
import {
  compactEmbeddingEntry,
  expandEmbeddingEntry,
  type CardEmbeddingIndexEntry,
} from "@/core/identify/cardEmbeddingEntry";
import { partitionVisualEmbeddingWork } from "@/core/identify/visualIndexReuse";
import {
  buildEmbeddingWithCheckpoints,
  type EmbeddingCheckpointOptions,
} from "@/core/identify/embeddingCheckpoint";
import { parseEmbeddingShardMeta } from "./embeddingShardMeta";
import {
  createDiskEmbeddingShardLoader,
  materializeDiskEmbeddingShard,
  writeEmbeddingShard,
} from "./embeddingShardFiles";
import { CARD_EMBED_SHARD_FILES } from "@/lib/packAssetUrls";
import { packDataDir } from "@/lib/packPaths";

import { listPackIdsContaining } from "@/lib/packPaths";
export type {
  CardEmbeddingIndexEntry,
  CardEmbeddingIndexEntryWire,
} from "@/core/identify/cardEmbeddingEntry";

export type CardEmbeddingIndexMeta = {
  version: 1;
  packId: string;
  model: string;
  dim: number;
  builtAt: string;
  entries: CardEmbeddingIndexEntry[];
  /** Optional L2 pack centroid (f32) for client shortlist without full decode. */
  centroid?: number[];
};

const META_NAME = CARD_EMBED_SHARD_FILES.meta;
const BIN_NAME = "card-embedding-index.f32";
/** Half-precision matrix for on-device IndexedDB shards (same vectors as f32). */
const BIN_F16_NAME = CARD_EMBED_SHARD_FILES.f16;

export { embeddingCheckpointInterval } from "@/core/identify/embeddingCheckpoint";

export type LoadedIndex = {
  meta: CardEmbeddingIndexMeta;
  matrix: Float32Array;
  mtimeMs: number;
  /** L2-normalized mean of all rows — multi-pack shortlist gate. */
  centroid: Float32Array;
  /** entry.row → entry (matrix scan hits map back to catalogue rows). */
  byRow: (CardEmbeddingIndexEntry | undefined)[];
};

/** Fill centroid/byRow for disk loads and unit fixtures. */
export function materializeEmbeddingIndex(partial: {
  meta: CardEmbeddingIndexMeta;
  matrix: Float32Array;
  mtimeMs: number;
}): LoadedIndex {
  return materializeDiskEmbeddingShard(partial);
}

export function cardEmbeddingIndexMetaPath(packId: string): string {
  return path.join(packDataDir(packId), META_NAME);
}

export function cardEmbeddingIndexBinPath(packId: string): string {
  return path.join(packDataDir(packId), BIN_NAME);
}

export function cardEmbeddingIndexF16Path(packId: string): string {
  return path.join(packDataDir(packId), BIN_F16_NAME);
}

const diskIndex = createDiskEmbeddingShardLoader<
  CardEmbeddingIndexEntry,
  CardEmbeddingIndexMeta,
  LoadedIndex
>({
  paths: (packId) => ({
    meta: cardEmbeddingIndexMetaPath(packId),
    f32: cardEmbeddingIndexBinPath(packId),
    f16: cardEmbeddingIndexF16Path(packId),
  }),
  parseMeta(raw, packId) {
    const parsed = parseEmbeddingShardMeta(
      raw,
      {
        packId,
        model: CARD_EMBED_MODEL,
        dim: CARD_EMBED_DIM,
      },
      expandEmbeddingEntry,
    );
    return parsed;
  },
  materialize: materializeEmbeddingIndex,
});

export const loadCardEmbeddingIndex = diskIndex.load;

export function listCardEmbeddingIndexPackIds(): string[] {
  return listPackIdsContaining(META_NAME);
}

function rowVector(matrix: Float32Array, row: number): Float32Array {
  const start = row * CARD_EMBED_DIM;
  return matrix.subarray(start, start + CARD_EMBED_DIM);
}

/**
 * Prefer UI/catalog locale when embed distances are within this milli-epsilon
 * (FR scan → FR face, not the EN twin of the same printKey).
 */
export const EMBED_LANG_TIE_EPS = 25;

/** Keep best lang per printKey (same art across locales floods the margin). */
export function dedupeByPrintKey(
  rows: CardVisualMatch[],
  preferLang?: string | null,
): CardVisualMatch[] {
  const prefer = preferLang?.trim().toLowerCase() || null;
  const best = new Map<string, CardVisualMatch>();
  for (const row of rows) {
    const prev = best.get(row.printKey);
    if (!prev) {
      best.set(row.printKey, row);
      continue;
    }
    if (row.distance < prev.distance) {
      // Preferred lang may win a small embed reverse (text-heavy faces).
      if (
        prefer &&
        prev.lang === prefer &&
        row.lang !== prefer &&
        prev.distance - row.distance <= EMBED_LANG_TIE_EPS
      ) {
        continue;
      }
      best.set(row.printKey, row);
      continue;
    }
    if (
      prefer &&
      row.lang === prefer &&
      prev.lang !== prefer &&
      row.distance - prev.distance <= EMBED_LANG_TIE_EPS
    ) {
      best.set(row.printKey, row);
    }
  }
  return [...best.values()].sort(
    (a, b) => a.distance - b.distance || a.printKey.localeCompare(b.printKey),
  );
}

function hitsToMatches(
  index: LoadedIndex,
  hits: { row: number; distance: number }[],
): CardVisualMatch[] {
  const scored: CardVisualMatch[] = [];
  for (const hit of hits) {
    const entry = index.byRow[hit.row] ?? index.meta.entries[hit.row];
    if (!entry) continue;
    scored.push({
      printKey: entry.printKey,
      lang: entry.lang,
      distance: hit.distance,
      artRel: entry.artRel,
      packId: index.meta.packId,
    });
  }
  return scored;
}

/** Top‑k nearest by cosine; `distance` = milli-dissimilarity. */
export function matchCardEmbedding(
  query: Float32Array,
  index: LoadedIndex,
  opts?: {
    limit?: number;
    maxDistance?: number;
    minMargin?: number;
    preferLang?: string | null;
  },
): CardVisualMatch[] {
  const limit = opts?.limit ?? 5;
  const maxDistance = opts?.maxDistance ?? 450;
  const minMargin = opts?.minMargin ?? 20;
  // Over-fetch before lang dedupe so preferLang can still win.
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
  const top = dedupeByPrintKey(scored, opts?.preferLang).slice(0, limit);
  if (top.length >= 2 && top[1]!.distance - top[0]!.distance < minMargin) {
    return top.map((row) => ({ ...row, ambiguous: true }));
  }
  return top;
}

/**
 * Multi-pack embed: pack-centroid shortlist → exact scan survivors.
 * Fail-opens to remaining packs when the shortlist yields nothing under
 * `maxDistance` (honest recall > premature miss).
 */
export function matchCardEmbeddingAcrossPacks(
  query: Float32Array,
  opts?: {
    limit?: number;
    maxDistance?: number;
    minMargin?: number;
    packIds?: string[];
    preferLang?: string | null;
  },
): CardVisualMatch[] {
  const packIds = opts?.packIds ?? listCardEmbeddingIndexPackIds();
  const limit = opts?.limit ?? 5;
  const maxDistance = opts?.maxDistance ?? 450;
  const loaded: LoadedIndex[] = [];
  for (const packId of packIds) {
    const index = loadCardEmbeddingIndex(packId);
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

  const scanPack = (index: LoadedIndex): CardVisualMatch[] =>
    matchCardEmbedding(query, index, {
      limit: Math.max(limit, 12),
      maxDistance,
      minMargin: 0,
      preferLang: opts?.preferLang,
    });

  const scored: CardVisualMatch[] = [];
  for (const row of shortlisted) {
    scored.push(...scanPack(row.index));
  }

  // Fail-open: centroid gate missed every in-range neighbor → full scan.
  if (!scored.length) {
    for (const index of loaded) {
      if (shortlistIds.has(index.meta.packId)) continue;
      scored.push(...scanPack(index));
    }
  }

  const top = dedupeByPrintKey(scored, opts?.preferLang).slice(0, limit);
  const minMargin = opts?.minMargin ?? 20;
  if (top.length >= 2 && top[1]!.distance - top[0]!.distance < minMargin) {
    return top.map((row) => ({ ...row, ambiguous: true }));
  }
  return top.map(({ ambiguous: _a, ...row }) => row);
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
      scored.push({
        printKey: entry.printKey,
        lang: entry.lang,
        distance,
        artRel: entry.artRel,
        packId: index.meta.packId,
      });
    }
  }
  return dedupeByPrintKey(scored, opts?.preferLang).slice(0, limit);
}

/**
 * Partition visual rows into reusable vectors vs rows that need encoding.
 * Pure — unit-tested without ONNX.
 */
export function partitionEmbeddingWork(
  source: readonly CardVisualIndexEntry[],
  existing: LoadedIndex | null,
  reuseExisting: boolean,
): {
  reuse: { row: CardVisualIndexEntry; vec: Float32Array }[];
  todo: CardVisualIndexEntry[];
} {
  if (!reuseExisting || !existing?.meta.entries.length) {
    return { reuse: [], todo: [...source] };
  }
  if (
    existing.meta.model !== CARD_EMBED_MODEL ||
    existing.meta.dim !== CARD_EMBED_DIM
  ) {
    return { reuse: [], todo: [...source] };
  }
  return partitionVisualEmbeddingWork(
    source,
    existing.meta.entries,
    existing.matrix,
    CARD_EMBED_DIM,
    (row) => row.printKey,
    (entry) => entry.printKey,
  );
}

function entryFromVisual(
  row: CardVisualIndexEntry,
  rowIndex: number,
): CardEmbeddingIndexEntry {
  return {
    printKey: row.printKey,
    lang: row.lang,
    set: row.set,
    card: row.card,
    artRel: row.artRel,
    row: rowIndex,
    ...(row.fp ? { fp: row.fp } : {}),
  };
}

/**
 * Persist card embedding shards (json + f32 + f16). Atomic tmp→rename so a
 * killed Sync never leaves a truncated matrix as the live index.
 */
export function persistCardEmbeddingIndex(
  packId: string,
  entries: readonly CardEmbeddingIndexEntry[],
  vectors: readonly Float32Array[],
): CardEmbeddingIndexMeta {
  const meta = writeEmbeddingShard({
    packId,
    model: CARD_EMBED_MODEL,
    dim: CARD_EMBED_DIM,
    files: {
      meta: cardEmbeddingIndexMetaPath(packId),
      f32: cardEmbeddingIndexBinPath(packId),
      f16: cardEmbeddingIndexF16Path(packId),
    },
    entries,
    vectors,
    compact: compactEmbeddingEntry,
    extra: {},
    label: "persistCardEmbeddingIndex",
  });
  diskIndex.invalidate(packId);
  return meta;
}

/**
 * Build embedding matrix from an existing visual index (same artRel paths).
 * Invoked by Catalogue Sync via {@link runDataPackCardEmbeddingIndex}.
 *
 * With `reuseExisting` (default true), keeps vectors whose printKey+artRel
 * and face fingerprint still match — only new / moved / rewritten faces are
 * re-encoded, and nothing is written when the result equals the prior index.
 *
 * Mid-build checkpoints flush canonical shards so a worker restart can resume
 * via {@link partitionEmbeddingWork} instead of restarting from zero.
 */
export async function buildCardEmbeddingIndex(
  opts: {
    packId: string;
    /** Reuse entries from the dHash visual index when present. */
    entries?: readonly CardVisualIndexEntry[];
    limit?: number;
    /** Keep prior vectors for unchanged printKey+artRel (default true). */
    reuseExisting?: boolean;
  } & EmbeddingCheckpointOptions,
): Promise<CardEmbeddingIndexMeta> {
  const visual =
    opts.entries ?? loadCardVisualIndex(opts.packId)?.entries ?? [];
  const source = opts.limit != null ? visual.slice(0, opts.limit) : visual;
  if (!source.length) {
    throw new Error(
      `buildCardEmbeddingIndex: no visual index entries for ${opts.packId}`,
    );
  }

  const reuseExisting = opts.reuseExisting !== false;
  const prior = reuseExisting ? loadCardEmbeddingIndex(opts.packId) : null;
  const { reuse, todo } = partitionEmbeddingWork(source, prior, reuseExisting);

  const packRoot = packDataDir(opts.packId);
  return buildEmbeddingWithCheckpoints({
    reuse,
    todo,
    dimension: CARD_EMBED_DIM,
    onProgress: opts.onProgress,
    onCheckpoint: opts.onCheckpoint,
    checkpointEvery: opts.checkpointEvery,
    priorMeta: prior?.meta,
    entryFor: entryFromVisual,
    entriesEqual: embeddingEntriesEqual,
    persist: (entries, vectors) =>
      persistCardEmbeddingIndex(opts.packId, entries, vectors),
    emptyError: `buildCardEmbeddingIndex: zero embeddings for ${opts.packId}`,
    async encode(row) {
      const abs = path.join(packRoot, ...row.artRel.split("/"));
      if (!existsSync(abs)) return null;
      const raw = readFileSync(abs);
      const band = await extractCardArtBand(raw);
      return band ? embedArtBandBuffer(band) : null;
    },
  });
}

/** Same rows in the same order (printKey, lang, artRel, fp) — ignores `builtAt`. */
export function embeddingEntriesEqual(
  a: readonly CardEmbeddingIndexEntry[],
  b: readonly CardEmbeddingIndexEntry[],
): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!;
    const y = b[i]!;
    if (
      x.printKey !== y.printKey ||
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

/** True when at least one pack in scope has a usable embedding index. */
export function embeddingIndexesAvailable(packIds?: string[]): boolean {
  const ids = packIds?.length
    ? packIds
    : listCardEmbeddingIndexPackIds().length
      ? listCardEmbeddingIndexPackIds()
      : listCardVisualIndexPackIds();
  for (const id of ids) {
    if (loadCardEmbeddingIndex(id)?.meta.entries.length) return true;
  }
  return false;
}
