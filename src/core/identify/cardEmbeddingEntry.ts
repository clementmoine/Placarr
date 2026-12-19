/**
 * On-wire embedding meta entries — compact form drops the redundant
 * `cards/{lang}/{set}/{card}/` prefix from `artRel` (largest JSON field).
 * Loaders expand back to a full `artRel` before matching / face URLs.
 */
import { embeddingEntryCodec } from "./embeddingEntryCodec";

export type CardEmbeddingIndexEntry = {
  printKey: string;
  lang: string;
  set: string;
  card: string;
  artRel: string;
  /** Row index into the Float32 matrix. */
  row: number;
  /** Face file fingerprint the vector was computed from (see visual index). */
  fp?: string;
};

/** Disk / wire shape — `art` basename XOR full `artRel` for odd paths. */
export type CardEmbeddingIndexEntryWire = {
  printKey: string;
  lang: string;
  set: string;
  card: string;
  row: number;
  art?: string;
  artRel?: string;
  fp?: string;
};

export function standardArtRel(
  lang: string,
  set: string,
  card: string,
  artFile: string,
): string {
  return `cards/${lang}/${set}/${card}/${artFile}`;
}

const codec = embeddingEntryCodec({
  fields: ["printKey", "lang", "set", "card"] as const,
  standardArtRel: ({ lang, set, card }, artFile) =>
    standardArtRel(lang, set, card, artFile),
});

/** Expand a wire/disk entry to the in-memory shape (full `artRel`). */
export function expandEmbeddingEntry(
  raw: CardEmbeddingIndexEntryWire | CardEmbeddingIndexEntry,
): CardEmbeddingIndexEntry | null {
  return codec.expand(raw);
}

/** Compact for disk/wire: prefer short `art` when the path is standard. */
export function compactEmbeddingEntry(
  entry: CardEmbeddingIndexEntry,
): CardEmbeddingIndexEntryWire {
  return codec.compact(entry);
}

export function expandEmbeddingEntries(
  raw: readonly (CardEmbeddingIndexEntryWire | CardEmbeddingIndexEntry)[],
): CardEmbeddingIndexEntry[] {
  const out: CardEmbeddingIndexEntry[] = [];
  for (const row of raw) {
    const expanded = expandEmbeddingEntry(row);
    if (expanded) out.push(expanded);
  }
  return out;
}
