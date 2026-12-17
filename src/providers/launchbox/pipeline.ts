import type {
  ProviderCatalogHooks,
  ProviderCatalogRefreshOpts,
  ProviderCatalogStatus,
} from "@/types/providerModule";
import { indexFileCatalogStatus } from "@/providers/shared/catalogCorpus";

import {
  buildLaunchBoxIndex,
  ensureLaunchBoxIndex,
  getLaunchBoxIndexPath,
} from "./indexStore";
import {
  listLaunchBoxImageCatalogue,
  toProviderCatalogPreviewPage,
} from "./catalogue";
import { retryWithWikipediaTitleAlias } from "@/providers/shared/wikipediaTitleAliases";
import { CATALOGUE_PREVIEW_PAGE_SIZE } from "@/providers/shared/cataloguePreview";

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
  preview: {
    async list(input) {
      const db = await ensureLaunchBoxIndex();
      if (!db) throw new Error("LaunchBox image index unavailable");
      const options = {
        query: input.query,
        type: input.filter,
        page: input.page,
        limit: CATALOGUE_PREVIEW_PAGE_SIZE,
      };
      const page = listLaunchBoxImageCatalogue(db, options);
      const result = await retryWithWikipediaTitleAlias(
        input.query,
        page,
        (candidate) => candidate.total > 0,
        ({ english }) =>
          listLaunchBoxImageCatalogue(db, { ...options, query: english }),
      );
      return toProviderCatalogPreviewPage(result);
    },
  },
};
