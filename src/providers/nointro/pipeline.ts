import type {
  ProviderCatalogHooks,
  ProviderCatalogRefreshOpts,
  ProviderCatalogStatus,
} from "@/types/providerModule";
import { indexFileCatalogStatus } from "@/providers/shared/catalogCorpus";

import { buildNoIntroIndex, getNoIntroIndexPath } from "./indexStore";
import { ensureNoIntroIndex, listNoIntroGamesForPreview } from "./indexStore";
import { isNoIntroDatSourceConfigured } from "./syncDatPack";
import {
  cataloguePreviewPage,
  CATALOGUE_PREVIEW_PAGE_SIZE,
} from "@/providers/shared/cataloguePreview";
import { createLog } from "@/lib/log";

const noIntroLog = createLog("No-Intro");

export async function refreshNoIntroCatalog(
  opts?: ProviderCatalogRefreshOpts,
): Promise<void> {
  // No DAT / pack configured → nothing to build. Soft-skip even for manual
  // admin Sync so the job does not fail→retry (attempts spam) forever.
  if (!isNoIntroDatSourceConfigured({ allowDownload: true })) {
    noIntroLog.warn(
      "sync skipped — set NOINTRO_DAT_PATH or NOINTRO_DAT_PACK / URL, then admin Local indexes",
    );
    return;
  }
  const db = await buildNoIntroIndex({ allowDownload: true });
  if (db) return;
  // Source configured but build still empty (bad path / empty zip / parse).
  // Auto: keep soft (Plex-like). Manual: fail so admin sees the misconfig.
  if (opts?.auto) {
    noIntroLog.warn(
      "auto sync skipped — DAT source configured but index build returned empty",
    );
    return;
  }
  throw new Error("No-Intro index build failed");
}

export function noIntroCatalogStatus(): ProviderCatalogStatus {
  // Sans source de DAT, un index absent n'est pas « à rafraîchir ».
  return indexFileCatalogStatus(getNoIntroIndexPath(), {
    syncConfigured: isNoIntroDatSourceConfigured(),
  });
}

export const nointroCatalog: ProviderCatalogHooks = {
  dataPack: "nointro",
  legacyWorkKind: "nointroIndexSync",
  status: noIntroCatalogStatus,
  refresh: refreshNoIntroCatalog,
  preview: {
    async list(input) {
      const db = await ensureNoIntroIndex();
      if (!db) throw new Error("No-Intro index unavailable");
      const result = listNoIntroGamesForPreview(db, {
        query: input.query,
        page: input.page,
        limit: CATALOGUE_PREVIEW_PAGE_SIZE,
      });
      return cataloguePreviewPage(
        result.entries.map((game) => ({
          id: String(game.id),
          title: game.name,
          subtitle: game.datName,
          details: [
            game.region,
            game.languages?.join(", "),
            game.productCode ? `Product code: ${game.productCode}` : undefined,
          ].filter((detail): detail is string => Boolean(detail)),
        })),
        result.total,
        result.page,
      );
    },
  },
};
