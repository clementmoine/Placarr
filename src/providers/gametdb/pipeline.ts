import type {
  ProviderCatalogHooks,
  ProviderCatalogStatus,
} from "@/types/providerModule";
import { indexFileCatalogStatus } from "@/providers/shared/catalogCorpus";

import {
  buildGameTdbIndex,
  ensureGameTdbIndex,
  getGameTdbIndexPath,
  listGameTdbGamesForPreview,
} from "./indexStore";
import { gameTdbAttachments } from "./resolver";
import { runWithConcurrency } from "@/lib/async";
import { cataloguePreviewPage } from "@/providers/shared/cataloguePreview";
import type { ProviderCatalogPreviewEntry } from "@/types/providerModule";

const PREVIEW_PAGE_SIZE = 12;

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
  preview: {
    async list(input) {
      const db = await ensureGameTdbIndex();
      if (!db) throw new Error("GameTDB index unavailable");
      const result = listGameTdbGamesForPreview(db, {
        query: input.query,
        page: input.page,
        limit: PREVIEW_PAGE_SIZE,
      });
      const entries = await runWithConcurrency(
        result.entries,
        3,
        async (game): Promise<ProviderCatalogPreviewEntry> => {
          const title =
            game.locales.find((locale) => locale.lang === "EN")?.title ??
            game.locales[0]?.title ??
            game.dumpName ??
            game.id;
          const cover = (await gameTdbAttachments(game)).find(
            (attachment) => attachment.type === "cover",
          );
          return {
            id: String(game.rowId),
            title,
            subtitle: game.platform,
            ...(cover ? { imageUrl: cover.url } : {}),
            details: [
              `Product code: ${game.productCode}`,
              game.region,
              game.publisher,
              game.releaseDate,
            ].filter((detail): detail is string => Boolean(detail)),
          };
        },
      );
      return cataloguePreviewPage(
        entries,
        result.total,
        result.page,
        PREVIEW_PAGE_SIZE,
      );
    },
  },
};
