import type {
  ProviderCatalogHooks,
  ProviderCatalogRefreshOpts,
  ProviderCatalogStatus,
} from "@/types/providerModule";
import { indexFileCatalogStatus } from "@/providers/shared/catalogCorpus";

import { buildLaunchBoxIndex, getLaunchBoxIndexPath } from "./indexStore";

export async function refreshLaunchBoxCatalog(
  _opts?: ProviderCatalogRefreshOpts,
): Promise<void> {
  const db = await buildLaunchBoxIndex({ allowDownload: true });
  if (!db) throw new Error("LaunchBox index build failed");
}

export function launchBoxCatalogStatus(): ProviderCatalogStatus {
  return indexFileCatalogStatus(getLaunchBoxIndexPath());
}

export const launchboxCatalog: ProviderCatalogHooks = {
  dataPack: "launchbox",
  legacyWorkKind: "launchboxIndexSync",
  status: launchBoxCatalogStatus,
  refresh: refreshLaunchBoxCatalog,
};
