import type {
  ProviderCatalogHooks,
  ProviderCatalogStatus,
} from "@/types/providerModule";
import { indexFileCatalogStatus } from "@/providers/shared/catalogCorpus";

import {
  buildRedumpBarcodeIndex,
  ensureRedumpBarcodeIndex,
  getRedumpIndexPath,
  listRedumpBarcodePreview,
} from "./barcodeIndex";
import {
  cataloguePreviewPage,
  CATALOGUE_PREVIEW_PAGE_SIZE,
} from "@/providers/shared/cataloguePreview";

export async function refreshRedumpCatalog(): Promise<void> {
  const db = await buildRedumpBarcodeIndex();
  if (!db) throw new Error("Redump barcode index build failed");
}

export function redumpCatalogStatus(): ProviderCatalogStatus {
  return indexFileCatalogStatus(getRedumpIndexPath());
}

export const redumpCatalog: ProviderCatalogHooks = {
  dataPack: "redump",
  status: redumpCatalogStatus,
  refresh: refreshRedumpCatalog,
  preview: {
    async list(input) {
      const db = await ensureRedumpBarcodeIndex();
      if (!db) throw new Error("Redump index unavailable");
      const result = listRedumpBarcodePreview(db, {
        query: input.query,
        page: input.page,
        limit: CATALOGUE_PREVIEW_PAGE_SIZE,
      });
      return cataloguePreviewPage(
        result.entries.map((disc) => ({
          id: String(disc.discId),
          title: `Redump disc ${disc.discId}`,
          details: disc.barcodes.map((barcode) => `Barcode: ${barcode}`),
        })),
        result.total,
        result.page,
      );
    },
  },
};
