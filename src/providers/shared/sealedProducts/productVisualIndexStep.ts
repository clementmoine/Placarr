/**
 * Rebuild the sealed-product dHash index for a catalogue dataPack.
 *
 * Walks `products/{slug}/{lang}/art.*` (catalogue-ranked). Full-frame
 * signals only — never CARD_ART_BAND. Incremental on face fingerprints.
 */
import { existsSync } from "node:fs";

import {
  buildProductVisualIndex,
  loadProductVisualIndex,
  type ProductVisualIndexFile,
} from "@/core/identify/productVisualIndex";
import { packSealedProductsDir } from "@/lib/packPaths";

export async function runDataPackProductVisualIndex(
  packId: string,
  opts?: {
    langs?: readonly string[];
    limit?: number;
    force?: boolean;
    onLog?: (line: string) => void;
  },
): Promise<ProductVisualIndexFile> {
  const before = loadProductVisualIndex(packId);
  // A prebuilt index can be installed without the corresponding local assets.
  if (
    before?.entries.length &&
    !opts?.force &&
    opts?.limit == null &&
    !existsSync(packSealedProductsDir(packId))
  ) {
    return before;
  }

  const preferred = opts?.langs?.[0]?.trim().toLowerCase();
  const file = await buildProductVisualIndex({
    packId,
    lang: preferred || undefined,
    limit: opts?.limit,
    prior: opts?.force ? null : undefined,
  });
  const written = !before || before.builtAt !== file.builtAt;
  opts?.onLog?.(
    written
      ? `── product visual index — ${file.entries.length} face${file.entries.length === 1 ? "" : "s"}`
      : `── product visual index — ${file.entries.length} faces unchanged, not rewritten`,
  );
  return file;
}
