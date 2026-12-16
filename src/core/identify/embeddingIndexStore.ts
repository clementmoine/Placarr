/**
 * Socle des index d'embeddings d'un pack : shard disque (json + f32 + f16),
 * recherche exacte, réemploi des vecteurs, construction reprenable.
 *
 * Cartes et produits scellés n'y diffèrent que par les paramètres : fichiers,
 * champ clé, forme compacte d'une entrée, cadrage et encodeur.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { CARD_EMBED_DIM, CARD_EMBED_MODEL } from "@/core/identify/cardEmbed";
import {
  shortlistPacksByCentroid,
  topKMilliDistances,
} from "@/core/identify/cardEmbeddingSearch";
import {
  buildEmbeddingWithCheckpoints,
  type EmbeddingCheckpointOptions,
} from "@/core/identify/embeddingCheckpoint";
import {
  partitionVisualEmbeddingWork,
  sameIndexRows,
} from "@/core/identify/visualIndexReuse";
import {
  byDistanceThenKey,
  topWithAmbiguity,
} from "@/core/identify/visualMatchRanking";
import { listPackIdsContaining, packDataDir } from "@/lib/packPaths";

import {
  createDiskEmbeddingShardLoader,
  materializeDiskEmbeddingShard,
  writeEmbeddingShard,
} from "./embeddingShardFiles";
import {
  parseEmbeddingShardMeta,
  type EmbeddingShardMeta,
} from "./embeddingShardMeta";

/**
 * Prefer UI/catalog locale when embed distances are within this milli-epsilon
 * (FR scan → FR face, not the EN twin of the same object).
 */
export const EMBED_LANG_TIE_EPS = 25;

export type LoadedEmbeddingIndex<Entry, Meta> = {
  meta: Meta;
  matrix: Float32Array;
  mtimeMs: number;
  /** L2-normalized mean of all rows — multi-pack shortlist gate. */
  centroid: Float32Array;
  /** entry.row → entry (matrix scan hits map back to catalogue rows). */
  byRow: (Entry | undefined)[];
};

export type EmbeddingMatchOptions = {
  limit?: number;
  maxDistance?: number;
  minMargin?: number;
  preferLang?: string | null;
};

export type EmbeddingBuildOptions<Face> = {
  packId: string;
  /** Reuse entries from the dHash visual index when present. */
  entries?: readonly Face[];
  limit?: number;
  /** Keep prior vectors for unchanged faces (default true). */
  reuseExisting?: boolean;
} & EmbeddingCheckpointOptions;

type FaceRow = { lang: string; artRel: string; fp?: string };

export function createEmbeddingIndexStore<
  Key extends string,
  Face extends FaceRow & Record<Key, string>,
  Entry extends FaceRow & { row: number } & Record<Key, string>,
  Match extends {
    lang: string;
    distance: number;
    ambiguous?: boolean;
  } & Record<Key, string>,
  Extra extends { cropMode?: "full" },
  Wire,
>(spec: {
  files: { meta: string; f32: string; f16: string };
  keyField: Key;
  /** Champs de meta propres à l'index, écrits et exigés à la relecture. */
  extra: Extra;
  compact: (entry: Entry) => Wire;
  expand: (wire: Wire) => Entry | null;
  entryFor: (face: Face, row: number) => Entry;
  toMatch: (entry: Entry, distance: number, packId: string) => Match;
  /** Vecteur d'un fichier de face, cadré comme l'index l'exige. */
  encode: (raw: Buffer) => Promise<Float32Array | null>;
  loadFaces: (packId: string) => { entries: readonly Face[] } | null;
  listFacePackIds: () => string[];
  labels: { build: string; persist: string };
}) {
  type Meta = EmbeddingShardMeta<Entry> & Extra;
  type Loaded = LoadedEmbeddingIndex<Entry, Meta>;
  const { keyField, extra, labels } = spec;

  const inPack = (file: string) => (packId: string) =>
    path.join(packDataDir(packId), file);
  const metaPath = inPack(spec.files.meta);
  const binPath = inPack(spec.files.f32);
  const f16Path = inPack(spec.files.f16);
  const shardPaths = (packId: string) => ({
    meta: metaPath(packId),
    f32: binPath(packId),
    f16: f16Path(packId),
  });

  const disk = createDiskEmbeddingShardLoader<Entry, Meta, Loaded>({
    paths: shardPaths,
    parseMeta(raw, packId) {
      const parsed = parseEmbeddingShardMeta(
        raw,
        { packId, model: CARD_EMBED_MODEL, dim: CARD_EMBED_DIM, ...extra },
        spec.expand,
      );
      return parsed && { ...parsed, ...extra };
    },
    materialize: materializeDiskEmbeddingShard<Entry, Meta>,
  });
  const load = disk.load;

  const listPackIds = () => listPackIdsContaining(spec.files.meta);

  /** Keep best lang per object (same art across locales floods the margin). */
  function dedupe(rows: Match[], preferLang?: string | null): Match[] {
    const prefer = preferLang?.trim().toLowerCase() || null;
    const best = new Map<string, Match>();
    for (const row of rows) {
      const prev = best.get(row[keyField]);
      if (!prev) {
        best.set(row[keyField], row);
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
        best.set(row[keyField], row);
        continue;
      }
      if (
        prefer &&
        row.lang === prefer &&
        prev.lang !== prefer &&
        row.distance - prev.distance <= EMBED_LANG_TIE_EPS
      ) {
        best.set(row[keyField], row);
      }
    }
    return [...best.values()].sort(byDistanceThenKey(keyField));
  }

  /** Top‑k nearest by cosine; `distance` = milli-dissimilarity. */
  function match(
    query: Float32Array,
    index: Loaded,
    opts?: EmbeddingMatchOptions,
  ): Match[] {
    const limit = opts?.limit ?? 5;
    // Over-fetch before lang dedupe so preferLang can still win.
    const hits = topKMilliDistances(
      query,
      index.matrix,
      index.meta.entries.length,
      {
        limit: Math.max(limit * 4, 16),
        maxDistance: opts?.maxDistance ?? 450,
        dim: index.meta.dim || CARD_EMBED_DIM,
      },
    );
    const scored: Match[] = [];
    for (const hit of hits) {
      const entry = index.byRow[hit.row] ?? index.meta.entries[hit.row];
      if (!entry) continue;
      scored.push(spec.toMatch(entry, hit.distance, index.meta.packId));
    }
    return topWithAmbiguity(
      dedupe(scored, opts?.preferLang),
      limit,
      opts?.minMargin ?? 20,
    );
  }

  /**
   * Multi-pack embed: pack-centroid shortlist → exact scan survivors.
   * Fail-opens to remaining packs when the shortlist yields nothing under
   * `maxDistance` (honest recall > premature miss).
   */
  function matchAcrossPacks(
    query: Float32Array,
    opts?: EmbeddingMatchOptions & { packIds?: string[] },
  ): Match[] {
    const limit = opts?.limit ?? 5;
    const loaded: Loaded[] = [];
    for (const packId of opts?.packIds ?? listPackIds()) {
      const index = load(packId);
      if (index?.meta.entries.length) loaded.push(index);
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

    // Marge nulle par pack : l'ambiguïté ne se juge qu'une fois tout fusionné.
    const scanPack = (index: Loaded): Match[] =>
      match(query, index, {
        limit: Math.max(limit, 12),
        maxDistance: opts?.maxDistance,
        minMargin: 0,
        preferLang: opts?.preferLang,
      });

    let scored = shortlisted.flatMap((row) => scanPack(row.index));
    // Fail-open: centroid gate missed every in-range neighbor → full scan.
    if (!scored.length) {
      scored = loaded
        .filter((index) => !shortlistIds.has(index.meta.packId))
        .flatMap(scanPack);
    }
    return topWithAmbiguity(
      dedupe(scored, opts?.preferLang),
      limit,
      opts?.minMargin ?? 20,
    );
  }

  /**
   * Partition visual rows into reusable vectors vs rows that need encoding.
   * Pure — unit-tested without ONNX.
   */
  function partition(
    source: readonly Face[],
    existing: Loaded | null,
    reuseExisting: boolean,
  ): { reuse: { row: Face; vec: Float32Array }[]; todo: Face[] } {
    if (
      !reuseExisting ||
      !existing?.meta.entries.length ||
      existing.meta.model !== CARD_EMBED_MODEL ||
      existing.meta.dim !== CARD_EMBED_DIM ||
      (extra.cropMode && existing.meta.cropMode !== extra.cropMode)
    ) {
      return { reuse: [], todo: [...source] };
    }
    return partitionVisualEmbeddingWork(
      source,
      existing.meta.entries,
      existing.matrix,
      CARD_EMBED_DIM,
      (row) => row[keyField],
      (entry) => entry[keyField],
    );
  }

  /** Same rows in the same order — ignores `builtAt`. */
  const entriesEqual = (a: readonly Entry[], b: readonly Entry[]) =>
    sameIndexRows(a, b, [keyField, "lang", "artRel", "row", "fp"]);

  /**
   * Persist shards (json + f32 + f16). Atomic tmp→rename so a killed Sync
   * never leaves a truncated matrix as the live index.
   */
  function persist(
    packId: string,
    entries: readonly Entry[],
    vectors: readonly Float32Array[],
  ): Meta {
    const meta = writeEmbeddingShard({
      packId,
      model: CARD_EMBED_MODEL,
      dim: CARD_EMBED_DIM,
      files: shardPaths(packId),
      entries,
      vectors,
      compact: spec.compact,
      extra,
      label: labels.persist,
    });
    disk.invalidate(packId);
    return meta;
  }

  /**
   * Build the matrix from an existing visual index (same artRel paths).
   *
   * With `reuseExisting` (default true), keeps vectors whose object, path and
   * face fingerprint still match — only new / moved / rewritten faces are
   * re-encoded, and nothing is written when the result equals the prior index.
   * Mid-build checkpoints flush canonical shards so a worker restart resumes
   * through `partition` instead of restarting from zero.
   */
  async function build(opts: EmbeddingBuildOptions<Face>): Promise<Meta> {
    const faces = opts.entries ?? spec.loadFaces(opts.packId)?.entries ?? [];
    const source = opts.limit != null ? faces.slice(0, opts.limit) : faces;
    if (!source.length) {
      throw new Error(
        `${labels.build}: no visual index entries for ${opts.packId}`,
      );
    }

    const reuseExisting = opts.reuseExisting !== false;
    const prior = reuseExisting ? load(opts.packId) : null;
    const { reuse, todo } = partition(source, prior, reuseExisting);

    const packRoot = packDataDir(opts.packId);
    return buildEmbeddingWithCheckpoints({
      reuse,
      todo,
      dimension: CARD_EMBED_DIM,
      onProgress: opts.onProgress,
      onCheckpoint: opts.onCheckpoint,
      checkpointEvery: opts.checkpointEvery,
      priorMeta: prior?.meta,
      entryFor: spec.entryFor,
      entriesEqual,
      persist: (entries, vectors) => persist(opts.packId, entries, vectors),
      emptyError: `${labels.build}: zero embeddings for ${opts.packId}`,
      async encode(row) {
        const abs = path.join(packRoot, ...row.artRel.split("/"));
        return existsSync(abs) ? spec.encode(readFileSync(abs)) : null;
      },
    });
  }

  /** True when at least one pack in scope has a usable embedding index. */
  function available(packIds?: string[]): boolean {
    const onDisk = packIds?.length ? packIds : listPackIds();
    const ids = onDisk.length ? onDisk : spec.listFacePackIds();
    return ids.some((id) => Boolean(load(id)?.meta.entries.length));
  }

  return {
    metaPath,
    binPath,
    f16Path,
    load,
    listPackIds,
    dedupe,
    match,
    matchAcrossPacks,
    partition,
    entriesEqual,
    persist,
    build,
    available,
  };
}
