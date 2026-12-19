/**
 * On-wire product embedding meta entries — compact form drops the
 * `products/{slug}/{lang}/` prefix from `artRel` when the path is standard.
 */
import { embeddingEntryCodec } from "./embeddingEntryCodec";

export type ProductEmbeddingIndexEntry = {
  productKey: string;
  lang: string;
  slug: string;
  artRel: string;
  /** Row index into the Float32 matrix. */
  row: number;
  fp?: string;
};

/** Disk / wire shape — `art` basename XOR full `artRel` for odd paths. */
export type ProductEmbeddingIndexEntryWire = {
  productKey: string;
  lang: string;
  slug: string;
  row: number;
  art?: string;
  artRel?: string;
  fp?: string;
};

export function standardProductArtRel(
  slug: string,
  lang: string,
  artFile: string,
): string {
  return `products/${slug}/${lang}/${artFile}`;
}

const codec = embeddingEntryCodec({
  fields: ["productKey", "lang", "slug"] as const,
  standardArtRel: ({ slug, lang }, artFile) =>
    standardProductArtRel(slug, lang, artFile),
});

export function expandProductEmbeddingEntry(
  raw: ProductEmbeddingIndexEntryWire | ProductEmbeddingIndexEntry,
): ProductEmbeddingIndexEntry | null {
  return codec.expand(raw);
}

export function compactProductEmbeddingEntry(
  entry: ProductEmbeddingIndexEntry,
): ProductEmbeddingIndexEntryWire {
  return codec.compact(entry);
}
