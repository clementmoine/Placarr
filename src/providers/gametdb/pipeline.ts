import { existsSync, statSync } from "node:fs";

import type {
  ProviderCatalogHooks,
  ProviderCatalogStatus,
} from "@/types/providerModule";
import { catalogMaxAgeMs } from "@/providers/shared/catalogCorpus";

import { buildGameTdbIndex, getGameTdbIndexPath } from "./indexStore";

export async function refreshGameTdbCatalog(): Promise<void> {
  const db = await buildGameTdbIndex({ allowDownload: true });
  if (!db) throw new Error("GameTDB index build failed");
}

export function gameTdbCatalogStatus(): ProviderCatalogStatus {
  const file = getGameTdbIndexPath();
  if (!existsSync(file)) return { empty: true, stale: true, lastSyncAt: null };
  try {
    const mtime = statSync(file).mtimeMs;
    return {
      empty: false,
      // Réveil par l'âge ; la Sync ne refait rien si les zips n'ont pas changé.
      stale: Date.now() - mtime > catalogMaxAgeMs(),
      lastSyncAt: new Date(mtime).toISOString(),
    };
  } catch {
    return { empty: true, stale: true, lastSyncAt: null };
  }
}

export const gametdbCatalog: ProviderCatalogHooks = {
  dataPack: "gametdb",
  status: gameTdbCatalogStatus,
  refresh: refreshGameTdbCatalog,
};
