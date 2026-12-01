import type {
  ProviderCatalogHooks,
  ProviderCatalogStatus,
} from "@/types/providerModule";
import { indexFileCatalogStatus } from "@/providers/shared/catalogCorpus";

import { buildRedumpBarcodeIndex, getRedumpIndexPath } from "./barcodeIndex";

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
};
