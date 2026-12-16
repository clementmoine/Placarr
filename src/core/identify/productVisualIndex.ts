/**
 * Offline visual index for sealed packshots (camera / photo → productKey).
 *
 * Full-frame dHash/aHash/color — **never** CARD_ART_BAND (borders and logos
 * are signal on sealed SKUs). Match is top‑k + user confirm — never auto-accept.
 *
 * Disk layout: `products/{slug}/{lang}/art.*` (ranked by catalogue criteria).
 */
import path from "node:path";

import { listRankedCatalogueFaceFiles } from "@/core/enrich/media/catalogueFaceFiles";
import {
  createVisualIndexStore,
  isFaceLang,
  matchVisualHash,
  readVisualFace,
  visualEntriesByKey,
  visualFaceKey,
} from "@/core/identify/visualIndexStore";
import { listSubdirectories as listSubdirs } from "@/lib/fs/dirs";
import { packSealedProductsDir } from "@/lib/packPaths";

export type ProductVisualIndexEntry = {
  /** `${packId}::${slug}` */
  productKey: string;
  lang: string;
  slug: string;
  /** Relative path under the pack data dir. */
  artRel: string;
  /** Full-frame dHash (64-bit binary string). */
  hash: string;
  aHash?: string;
  color?: string;
  fp?: string;
};

export type ProductVisualIndexFile = {
  version: 1;
  packId: string;
  lang: string;
  builtAt: string;
  entries: ProductVisualIndexEntry[];
};

export const PRODUCT_VISUAL_INDEX_VERSION = 1 as const;

const store = createVisualIndexStore<
  ProductVisualIndexEntry,
  ProductVisualIndexFile
>({
  fileName: "product-visual-index.json",
  versions: [1],
  comparedFields: [
    "productKey",
    "lang",
    "slug",
    "artRel",
    "hash",
    "aHash",
    "color",
    "fp",
  ],
});

export function makeProductKey(packId: string, slug: string): string {
  return `${packId.trim()}::${slug.trim()}`;
}

export function parseProductKey(
  productKey: string,
): { packId: string; slug: string } | null {
  const key = productKey.trim();
  const sep = key.indexOf("::");
  if (sep <= 0 || sep === key.length - 2) return null;
  const packId = key.slice(0, sep).trim();
  const slug = key.slice(sep + 2).trim();
  if (!packId || !slug) return null;
  return { packId, slug };
}

/** Reuse key for a product face row. */
export const productVisualEntryKey = visualFaceKey;

export const productVisualIndexEntriesEqual = store.entriesEqual;

export const productVisualIndexPath = store.indexPath;

export const productVisualIndexCountPath = store.countPath;

export const loadProductVisualIndex = store.load;

export const writeProductVisualIndexIfChanged = store.writeIfChanged;

export const writeProductVisualIndex = store.write;

/** Pack ids that already have a product visual index on disk. */
export const listProductVisualIndexPackIds = store.listPackIds;

/**
 * Ranked `art.*` siblings (catalogue criteria). Always full-frame files —
 * never a card-band crop. `face.json` is not SSOT.
 */
export function listProductArtFaces(dir: string): string[] {
  return listRankedCatalogueFaceFiles(dir, "art");
}

export function productIndexEntriesByKey(
  entries: readonly ProductVisualIndexEntry[] | null | undefined,
): Map<string, ProductVisualIndexEntry> | null {
  return visualEntriesByKey(entries, "productKey");
}

/**
 * Walk `products/{slug}/{lang}/art.*` and write (or return) the index.
 * Signals are always full-frame (`artBand: false`).
 */
export async function buildProductVisualIndex(opts: {
  packId: string;
  lang?: string;
  limit?: number;
  write?: boolean;
  prior?: readonly ProductVisualIndexEntry[] | null;
}): Promise<ProductVisualIndexFile> {
  const packId = opts.packId.trim();
  if (!packId) {
    throw new Error("buildProductVisualIndex: packId is required");
  }
  const preferredLang = opts.lang?.trim().toLowerCase() || null;
  const productsRoot = packSealedProductsDir(packId);
  const entries: ProductVisualIndexEntry[] = [];
  const seen = new Set<string>();
  const onDisk = opts.prior === null ? null : loadProductVisualIndex(packId);
  const prior = productIndexEntriesByKey(
    opts.prior === undefined ? onDisk?.entries : opts.prior,
  );
  const atLimit = () => opts.limit != null && entries.length >= opts.limit;

  for (const slug of listSubdirs(productsRoot)) {
    if (atLimit()) break;
    const slugDir = path.join(productsRoot, slug);
    for (const locale of listSubdirs(slugDir)) {
      if (atLimit()) break;
      if (!isFaceLang(locale)) continue;
      const lang = locale.toLowerCase();
      if (preferredLang && lang !== preferredLang) continue;
      const langDir = path.join(slugDir, lang);
      const productKey = makeProductKey(packId, slug);
      for (const artName of listProductArtFaces(langDir)) {
        if (atLimit()) break;
        const artRel = ["products", slug, lang, artName].join("/");
        const faceKey = productVisualEntryKey(productKey, lang, artRel);
        if (seen.has(faceKey)) continue;
        const abs = path.join(langDir, artName);
        // Full-frame — sealed packshots must never use CARD_ART_BAND.
        const face = await readVisualFace(
          abs,
          artRel,
          prior?.get(faceKey) ??
            prior?.get(productVisualEntryKey(productKey, lang)),
          { artBand: false },
        );
        if (!face) continue;
        seen.add(faceKey);
        entries.push(
          "reused" in face
            ? { ...face.reused, slug }
            : { productKey, lang, slug, artRel, ...face.signals },
        );
      }
    }
  }

  const langCounts = new Map<string, number>();
  for (const entry of entries) {
    langCounts.set(entry.lang, (langCounts.get(entry.lang) ?? 0) + 1);
  }
  const ranked = [...langCounts.entries()].sort(
    (a, b) => b[1]! - a[1]! || a[0]!.localeCompare(b[0]!),
  );
  const file: ProductVisualIndexFile = {
    version: PRODUCT_VISUAL_INDEX_VERSION,
    packId,
    lang: preferredLang ?? ranked[0]?.[0] ?? "multi",
    builtAt: new Date().toISOString(),
    entries,
  };
  if (opts.write === false) return file;
  return writeProductVisualIndexIfChanged(file, onDisk).file;
}

export type ProductVisualMatch = {
  productKey: string;
  lang: string;
  slug: string;
  distance: number;
  artRel: string;
  packId?: string;
  ambiguous?: boolean;
};

/** A catalogue row as a match — shared with the embedding index. */
export function productMatchFrom(
  entry: Pick<
    ProductVisualIndexEntry,
    "productKey" | "lang" | "slug" | "artRel"
  >,
  distance: number,
  packId: string,
): ProductVisualMatch {
  const { productKey, lang, slug, artRel } = entry;
  return { productKey, lang, slug, distance, artRel, packId };
}

/** Top‑k nearest dHash neighbours. Caller must confirm — never auto-accept. */
export function matchProductVisualHash(
  hash: string,
  index: ProductVisualIndexFile,
  opts?: { limit?: number; maxDistance?: number; minMargin?: number },
): ProductVisualMatch[] {
  return matchVisualHash(hash, index, "productKey", productMatchFrom, opts);
}
