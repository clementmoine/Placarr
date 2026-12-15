import { mkdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { computePackCentroid } from "@/core/identify/cardEmbeddingSearch";
import type { EmbeddingShardMeta } from "./embeddingShardMeta";
import { readJsonFile } from "@/lib/fs/jsonFile";
import { writeFileAtomic } from "@/lib/fs/writeFileAtomic";
import { invalidatePackDiscovery } from "@/lib/packPaths";
import { decodeFloat16Matrix, encodeFloat16Matrix } from "@/lib/shared/float16";

type EntryWithRow = { row: number };

export function materializeDiskEmbeddingShard<
  Entry extends EntryWithRow,
  Meta extends EmbeddingShardMeta<Entry>,
>(partial: {
  meta: Meta & { entries: Entry[] };
  matrix: Float32Array;
  mtimeMs: number;
}) {
  const { entries, dim } = partial.meta;
  const byRow = new Array<Entry | undefined>(entries.length);
  for (const entry of entries) {
    if (entry.row >= 0 && entry.row < entries.length) byRow[entry.row] = entry;
  }
  return {
    ...partial,
    byRow,
    centroid: computePackCentroid(partial.matrix, entries.length, dim),
  };
}

export function createDiskEmbeddingShardLoader<
  Entry extends EntryWithRow,
  Meta extends EmbeddingShardMeta<Entry>,
  Loaded,
>({
  paths,
  parseMeta,
  materialize,
}: {
  paths: (packId: string) => { meta: string; f32: string; f16: string };
  parseMeta: (raw: unknown, packId: string) => Meta | null;
  materialize: (partial: {
    meta: Meta;
    matrix: Float32Array;
    mtimeMs: number;
  }) => Loaded;
}) {
  const cache = new Map<string, { signature: string; index: Loaded }>();
  function load(packId: string): Loaded | null {
    const files = paths(packId);
    try {
      const ms = statSync(files.meta);
      const full = statSync(files.f32, { throwIfNoEntry: false });
      const matrixPath = full ? files.f32 : files.f16;
      const bs = full ?? statSync(matrixPath);
      const signature = [
        files.meta,
        matrixPath,
        ms.ino,
        ms.mtimeMs,
        ms.size,
        bs.ino,
        bs.mtimeMs,
        bs.size,
      ].join("\0");
      const cached = cache.get(packId);
      if (cached?.signature === signature) return cached.index;
      cache.delete(packId);

      const meta = parseMeta(readJsonFile<unknown>(files.meta), packId);
      if (!meta) return null;
      const length = meta.entries.length * meta.dim;
      const expectedBytes =
        length *
        (full ? Float32Array.BYTES_PER_ELEMENT : Uint16Array.BYTES_PER_ELEMENT);
      if (bs.size !== expectedBytes) return null;
      const buf = readFileSync(matrixPath);
      if (buf.byteLength !== expectedBytes) return null;
      const matrix = full
        ? new Float32Array(buf.buffer, buf.byteOffset, length)
        : decodeFloat16Matrix(buf, length);
      const index = materialize({
        meta,
        matrix,
        mtimeMs: Math.max(ms.mtimeMs, bs.mtimeMs),
      });
      cache.set(packId, { signature, index });
      return index;
    } catch {
      cache.delete(packId);
      return null;
    }
  }
  return { load, invalidate: (packId: string) => cache.delete(packId) };
}

export function writeEmbeddingShard<
  Entry extends EntryWithRow,
  Extra extends { cropMode?: "full" },
>({
  packId,
  model,
  dim,
  files,
  entries,
  vectors,
  compact,
  extra,
  label,
}: {
  packId: string;
  model: string;
  dim: number;
  files: { meta: string; f32: string; f16: string };
  entries: readonly Entry[];
  vectors: readonly Float32Array[];
  compact: (entry: Entry) => unknown;
  extra: Extra;
  label: string;
}): EmbeddingShardMeta<Entry> & Extra {
  if (entries.length !== vectors.length) {
    throw new Error(
      `${label}: entries (${entries.length}) ≠ vectors (${vectors.length})`,
    );
  }
  const matrix = new Float32Array(entries.length * dim);
  for (const [row, vector] of vectors.entries()) {
    if (vector.length !== dim) {
      throw new Error(
        `${label}: vector ${row} has dimension ${vector.length}, expected ${dim}`,
      );
    }
    matrix.set(vector, row * dim);
  }

  const meta: EmbeddingShardMeta<Entry> & Extra = {
    ...extra,
    version: 1,
    packId,
    model,
    dim,
    builtAt: new Date().toISOString(),
    entries: entries.map((entry, row) => ({ ...entry, row })),
    centroid: Array.from(computePackCentroid(matrix, entries.length, dim)),
  };
  mkdirSync(path.dirname(files.meta), { recursive: true });
  const matrixF16 = encodeFloat16Matrix(matrix);
  writeFileAtomic(
    files.f32,
    Buffer.from(matrix.buffer, matrix.byteOffset, matrix.byteLength),
  );
  writeFileAtomic(files.f16, Buffer.from(matrixF16));
  writeFileAtomic(
    files.meta,
    JSON.stringify({ ...meta, entries: meta.entries.map(compact) }),
  );
  invalidatePackDiscovery();
  return meta;
}
