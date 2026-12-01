import { existsSync, statSync } from "node:fs";

import type {
  ProviderCatalogHooks,
  ProviderCatalogStatus,
} from "@/types/providerModule";
import { catalogMaxAgeMs } from "@/providers/shared/catalogCorpus";

import { buildRedumpBarcodeIndex, getRedumpIndexPath } from "./barcodeIndex";

export async function refreshRedumpCatalog(): Promise<void> {
  const db = await buildRedumpBarcodeIndex();
  if (!db) throw new Error("Redump barcode index build failed");
}

export function redumpCatalogStatus(): ProviderCatalogStatus {
  const file = getRedumpIndexPath();
  if (!existsSync(file)) return { empty: true, stale: true, lastSyncAt: null };
  try {
    const mtime = statSync(file).mtimeMs;
    return {
      empty: false,
      stale: Date.now() - mtime > catalogMaxAgeMs(),
      lastSyncAt: new Date(mtime).toISOString(),
    };
  } catch {
    return { empty: true, stale: true, lastSyncAt: null };
  }
}

export const redumpCatalog: ProviderCatalogHooks = {
  dataPack: "redump",
  status: redumpCatalogStatus,
  refresh: refreshRedumpCatalog,
};
