export type EmbeddingShardMeta<Entry> = {
  version: 1;
  packId: string;
  model: string;
  dim: number;
  builtAt: string;
  entries: Entry[];
  centroid?: number[];
};

export function parseEmbeddingShardMeta<Entry extends { row: number }, Wire>(
  raw: unknown,
  expected: {
    packId: string;
    model: string;
    dim: number;
    cropMode?: "full";
    allowMissingCropMode?: boolean;
  },
  expandEntry: (entry: Wire) => Entry | null,
): (EmbeddingShardMeta<Entry> & { cropMode?: "full" }) | null {
  if (!raw || typeof raw !== "object") return null;
  const meta = raw as Record<string, unknown>;
  if (
    meta.version !== 1 ||
    meta.packId !== expected.packId ||
    meta.model !== expected.model ||
    meta.dim !== expected.dim ||
    typeof meta.builtAt !== "string" ||
    !Array.isArray(meta.entries) ||
    (expected.cropMode &&
      meta.cropMode !== expected.cropMode &&
      !(meta.cropMode === undefined && expected.allowMissingCropMode))
  )
    return null;

  const entries = new Array<Entry>(meta.entries.length);
  for (const rawEntry of meta.entries) {
    if (
      !rawEntry ||
      typeof rawEntry !== "object" ||
      !Number.isInteger(rawEntry.row)
    )
      return null;
    const entry = expandEntry(rawEntry as Wire);
    if (
      !entry ||
      entry.row < 0 ||
      entry.row >= entries.length ||
      entries[entry.row]
    )
      return null;
    entries[entry.row] = entry;
  }
  const centroid = meta.centroid;
  return {
    version: 1,
    packId: expected.packId,
    model: expected.model,
    dim: expected.dim,
    builtAt: meta.builtAt,
    entries,
    ...(expected.cropMode ? { cropMode: expected.cropMode } : {}),
    ...(Array.isArray(centroid) &&
    centroid.length === expected.dim &&
    centroid.every(Number.isFinite)
      ? { centroid }
      : {}),
  };
}
