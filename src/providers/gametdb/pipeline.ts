import type {
  ProviderCatalogHooks,
  ProviderCatalogStatus,
} from "@/types/providerModule";
import { indexFileCatalogStatus } from "@/providers/shared/catalogCorpus";

import { buildGameTdbIndex, getGameTdbIndexPath } from "./indexStore";

export async function refreshGameTdbCatalog(): Promise<void> {
  const db = await buildGameTdbIndex({ allowDownload: true });
  if (!db) throw new Error("GameTDB index build failed");
}

export function gameTdbCatalogStatus(): ProviderCatalogStatus {
  return indexFileCatalogStatus(getGameTdbIndexPath());
}

export const gametdbCatalog: ProviderCatalogHooks = {
  dataPack: "gametdb",
  status: gameTdbCatalogStatus,
  refresh: refreshGameTdbCatalog,
};
