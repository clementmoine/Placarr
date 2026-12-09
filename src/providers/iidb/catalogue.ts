import path from "node:path";
import { existsSync, statSync } from "node:fs";

import { readJsonFileIfExists } from "@/lib/fs/jsonFile";
import { writeFileAtomic } from "@/lib/fs/writeFileAtomic";
import { dataRoot } from "@/lib/runtimeData";
import { indexFileCatalogStatus } from "@/providers/shared/catalogCorpus";
import { syncShelfArtFiles } from "@/core/catalog/shelfArtFiles";
import type {
  ProviderCatalogHooks,
  ProviderCatalogPreviewEntry,
  ProviderCatalogRefreshOpts,
} from "@/types/providerModule";
import {
  cataloguePreviewPage,
  CATALOGUE_PREVIEW_PAGE_SIZE,
} from "@/providers/shared/cataloguePreview";

import { fetchIidbPlatformAssets, fetchIidbPlatforms } from "./fetch";
import type { IidbPlatform, IidbPlatformAsset } from "./parse";
import { createLog } from "@/lib/log";

const iiDBLog = createLog("iiDB");

type PlatformArt = {
  platform: IidbPlatform;
  assets: IidbPlatformAsset[];
  syncedAt?: number;
};
const INDEX_TTL_MS = 24 * 60 * 60 * 1000;

function cataloguePath(): string {
  return path.join(dataRoot(), "iidb", "shelf-art.json");
}

export function readIidbShelfArtCatalogue(): PlatformArt[] {
  return readJsonFileIfExists<PlatformArt[]>(cataloguePath()) ?? [];
}

async function refreshIidbIndex({
  limit,
  signal,
}: ProviderCatalogRefreshOpts): Promise<number> {
  const platforms = await fetchIidbPlatforms(signal);
  if (!platforms.length) throw new Error("iiDB did not return any platforms");
  const existing = new Map(
    readIidbShelfArtCatalogue().map((entry) => [entry.platform.id, entry]),
  );
  const targets = platforms.filter((platform) => platform.assetCount > 0);
  const selected = limit === undefined ? targets : targets.slice(0, limit);
  const failures: string[] = [];
  const index = cataloguePath();
  const checkpointTime =
    !existsSync(`${index}.complete`) && existsSync(index)
      ? statSync(index).mtimeMs
      : 0;

  for (const platform of selected) {
    signal?.throwIfAborted();
    const saved = existing.get(platform.id);
    if (
      saved &&
      saved.platform.name === platform.name &&
      saved.platform.assetCount === platform.assetCount &&
      Date.now() - (saved.syncedAt ?? checkpointTime) < INDEX_TTL_MS
    )
      continue;
    try {
      const assets = await Promise.all([
        fetchIidbPlatformAssets(platform.id, "platform_logo", signal),
        fetchIidbPlatformAssets(platform.id, "platform_icon", signal),
      ]);
      signal?.throwIfAborted();
      existing.set(platform.id, {
        platform,
        assets: assets.flat(),
        syncedAt: Date.now(),
      });
    } catch (error) {
      signal?.throwIfAborted();
      failures.push(platform.name);
      iiDBLog.warn(`${platform.name}:`, error);
      continue;
    }
    writeFileAtomic(cataloguePath(), JSON.stringify([...existing.values()]));
  }

  if (limit === undefined && failures.length === 0) {
    writeFileAtomic(
      cataloguePath(),
      JSON.stringify(targets.flatMap(({ id }) => existing.get(id) ?? [])),
    );
    writeFileAtomic(`${cataloguePath()}.complete`, "");
  }
  return failures.length;
}

export async function refreshIidbShelfArtCatalogue(
  opts: ProviderCatalogRefreshOpts = {},
): Promise<void> {
  if (opts.auto) return;
  const complete = `${cataloguePath()}.complete`;
  const fresh =
    existsSync(complete) &&
    existsSync(cataloguePath()) &&
    Date.now() - statSync(complete).mtimeMs < INDEX_TTL_MS;
  const existing = readIidbShelfArtCatalogue();
  if (!fresh && opts.limit === undefined && existing.length) {
    await syncShelfArtFiles(
      existing.flatMap(({ assets }) =>
        assets.map(({ rawUrl, previewUrl }) => ({ url: rawUrl, previewUrl })),
      ),
      opts.signal,
    );
  }
  const platformFailures =
    fresh && opts.limit === undefined ? 0 : await refreshIidbIndex(opts);
  const catalogue = readIidbShelfArtCatalogue();
  const platformRows = catalogue.slice(0, opts.limit ?? catalogue.length);
  const artwork = platformRows.flatMap(({ assets }) =>
    assets.map(({ rawUrl, previewUrl }) => ({ url: rawUrl, previewUrl })),
  );
  const imageFailures = await syncShelfArtFiles(artwork, opts.signal);
  if (platformFailures || imageFailures) {
    throw new Error(
      `iiDB: ${platformFailures} platform(s) and ${imageFailures} image(s) could not be synchronized`,
    );
  }
}

export const iidbShelfArtCatalogue: ProviderCatalogHooks = {
  dataPack: "iidb",
  status: () => ({ ...indexFileCatalogStatus(cataloguePath()), stale: false }),
  refresh: refreshIidbShelfArtCatalogue,
  preview: {
    list(input) {
      const query = input.query.trim().toLocaleLowerCase();
      const platforms = readIidbShelfArtCatalogue();
      const allAssets = platforms.flatMap(({ platform, assets }) =>
        assets.map((asset) => ({ platform, asset })),
      );
      const filters = (["platform_logo", "platform_icon"] as const).map(
        (kind) => ({
          value: kind,
          label: kind === "platform_logo" ? "Platform logos" : "Platform icons",
          count: allAssets.filter(({ asset }) => asset.kind === kind).length,
        }),
      );
      const filtered = allAssets.filter(({ platform, asset }) => {
        const matchesFilter = !input.filter || asset.kind === input.filter;
        const text = [platform.name, asset.author, asset.credits, ...asset.tags]
          .filter(Boolean)
          .join(" ")
          .toLocaleLowerCase();
        return matchesFilter && (!query || text.includes(query));
      });
      const pages = Math.max(
        1,
        Math.ceil(filtered.length / CATALOGUE_PREVIEW_PAGE_SIZE),
      );
      const page = Math.min(Math.max(1, input.page), pages);
      const start = (page - 1) * CATALOGUE_PREVIEW_PAGE_SIZE;
      const entries: ProviderCatalogPreviewEntry[] = filtered
        .slice(start, start + CATALOGUE_PREVIEW_PAGE_SIZE)
        .map(({ platform, asset }) => ({
          id: `${platform.id}:${asset.id}`,
          title:
            asset.kind === "platform_logo" ? "Platform logo" : "Platform icon",
          subtitle: platform.name,
          imageUrl: asset.previewUrl || asset.rawUrl,
          details: [
            asset.author ? `Author: ${asset.author}` : undefined,
            ...asset.tags,
          ].filter((detail): detail is string => Boolean(detail)),
        }));
      return cataloguePreviewPage(
        entries,
        filtered.length,
        page,
        CATALOGUE_PREVIEW_PAGE_SIZE,
        filters,
      );
    },
  },
};
