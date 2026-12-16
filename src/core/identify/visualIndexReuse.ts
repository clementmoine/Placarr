import { statSync } from "node:fs";

type FingerprintedFace = { artRel: string; fp?: string };

/** Cheap file identity in the existing on-disk size-mtime format. */
export function faceFingerprint(absPath: string): string | null {
  try {
    const stat = statSync(absPath);
    if (!stat.isFile()) return null;
    return `${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}`;
  } catch {
    return null;
  }
}

/** Same rows in the same order, compared on `fields` only. */
export function sameIndexRows<Row>(
  a: readonly Row[],
  b: readonly Row[],
  fields: readonly (keyof Row)[],
): boolean {
  return (
    a.length === b.length &&
    a.every((row, i) => fields.every((field) => row[field] === b[i]![field]))
  );
}

/** Legacy hashes without the full set of signals are recomputed. */
export function canReuseVisualEntry<
  Entry extends FingerprintedFace & { aHash?: string; color?: string },
>(prior: Entry | undefined, artRel: string, fp: string | null): prior is Entry {
  return Boolean(
    prior &&
    prior.artRel === artRel &&
    fp &&
    prior.fp === fp &&
    prior.aHash &&
    prior.color,
  );
}

/** Reuse vectors for the same object and face file, including legacy rows. */
export function partitionVisualEmbeddingWork<
  Face extends FingerprintedFace,
  Previous extends FingerprintedFace & { row: number },
>(
  source: readonly Face[],
  entries: readonly Previous[],
  matrix: Float32Array,
  dimension: number,
  faceObjectKey: (entry: Face) => string,
  previousObjectKey: (entry: Previous) => string,
): { reuse: { row: Face; vec: Float32Array }[]; todo: Face[] } {
  const key = (objectKey: string, artRel: string) => `${objectKey}\0${artRel}`;
  const byKey = new Map(
    entries.map((entry) => [
      key(previousObjectKey(entry), entry.artRel),
      entry,
    ]),
  );
  const reuse: { row: Face; vec: Float32Array }[] = [];
  const todo: Face[] = [];
  for (const row of source) {
    const prev = byKey.get(key(faceObjectKey(row), row.artRel));
    if (
      !prev ||
      (prev.fp && row.fp && prev.fp !== row.fp) ||
      !Number.isInteger(prev.row) ||
      prev.row < 0 ||
      (prev.row + 1) * dimension > matrix.length
    ) {
      todo.push(row);
      continue;
    }
    reuse.push({
      row,
      vec: matrix.slice(prev.row * dimension, (prev.row + 1) * dimension),
    });
  }
  return { reuse, todo };
}
