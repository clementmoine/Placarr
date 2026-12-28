import { existsSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

import {
  shelfArtFileKey,
  shelfArtFilePath,
  shelfArtKnownMissing,
  syncShelfArtFiles,
} from "@/core/catalog/shelfArtFiles";
import { listProbe } from "@/lib/dev/mappingProbe";
import { readJsonFileIfExists } from "@/lib/fs/jsonFile";
import { writeFileAtomic } from "@/lib/fs/writeFileAtomic";
import { createLog } from "@/lib/log";
import { dataRoot } from "@/lib/runtimeData";
import { textMatchKey } from "@/lib/text/fold";
import {
  cataloguePreviewPage,
  CATALOGUE_PREVIEW_PAGE_SIZE,
} from "@/providers/shared/cataloguePreview";
import { indexFileCatalogStatus } from "@/providers/shared/catalogCorpus";
import type {
  ShelfArtSuggestion,
  ProviderCatalogHooks,
  ShelfArtCatalogueEntry,
} from "@/types/providerModule";

const log = createLog("Shelf art");

export function localLogoCatalogue(
  provider: string,
  /** `null` : rien à chercher (collection vide), ce n'est pas un échec. */
  load: (signal?: AbortSignal) => Promise<ShelfArtCatalogueEntry[] | null>,
  aliases: Readonly<Record<string, string>> = {},
  options: {
    automatic?: boolean;
    transparentOnly?: boolean;
    downloadBatchSize?: number;
  } = {},
) {
  const file = () => path.join(dataRoot(), provider, "shelf-art.json");
  const progressFile = () =>
    path.join(dataRoot(), provider, "shelf-art-progress.json");
  const listShelfArtCatalogue = () =>
    readJsonFileIfExists<ShelfArtCatalogueEntry[]>(file()) ?? [];
  const catalog: ProviderCatalogHooks = {
    dataPack: provider,
    status: () => {
      const status = indexFileCatalogStatus(file());
      if (!options.automatic) return { ...status, stale: false };
      const progress = readJsonFileIfExists<{ pending: boolean }>(
        progressFile(),
      );
      const elapsed = status.lastSyncAt
        ? Date.now() - Date.parse(status.lastSyncAt)
        : Infinity;
      return {
        ...status,
        stale:
          status.stale ||
          (progress?.pending === true && elapsed >= 60 * 60 * 1000),
      };
    },
    async refresh({ auto, signal, limit } = {}) {
      if (auto && !options.automatic) return;
      const entries = await load(signal);
      if (!entries) return;
      if (!entries.length) throw new Error(`${provider}: aucun logo trouvé`);
      const selected = entries.slice(0, limit ?? entries.length);
      const artwork = selected.map(({ art }) => art);
      const targets =
        options.downloadBatchSize === undefined
          ? artwork
          : nextDownloadBatch(artwork, options.downloadBatchSize);
      await syncShelfArtFiles(targets, signal);
      signal?.throwIfAborted();
      const failures = countUrls(targets, isAwaited);
      const missing = countUrls(artwork, isMissing);
      const available = countUrls(artwork, (art) => !!cachedPreview(art));
      if (limit === undefined) {
        const accepted: ShelfArtCatalogueEntry[] = [];
        const pending =
          options.downloadBatchSize !== undefined &&
          entries.some(({ art }) => isAwaited(art));
        const candidates = pending
          ? [...entries, ...listShelfArtCatalogue()]
          : entries;
        const seen = new Set<string>();
        const transparency = new Map<string, boolean>();
        for (const entry of candidates) {
          signal?.throwIfAborted();
          const key = JSON.stringify([entry.name, entry.art.url]);
          if (seen.has(key)) continue;
          seen.add(key);
          if (options.transparentOnly) {
            const preview = cachedPreview(entry.art);
            if (!preview) continue;
            const transparent =
              transparency.get(preview) ??
              (await hasTransparentBackground(preview));
            transparency.set(preview, transparent);
            if (!transparent) continue;
          }
          accepted.push(entry);
        }
        if (!accepted.length)
          throw new Error(`${provider}: aucun logo utilisable`);
        writeFileAtomic(file(), JSON.stringify(accepted));
        if (options.automatic)
          writeFileAtomic(progressFile(), JSON.stringify({ pending }));
      }
      if (failures)
        throw new Error(`${provider}: ${failures} logo(s) non téléchargé(s)`);
      // Quelques logos disparus sont la vie d'une source ; la plupart, une
      // panne (CDN déplacé…), même si chaque adresse répond 404.
      if (missing > available)
        throw new Error(
          `${provider}: ${missing} logo(s) introuvable(s) pour ${available} en place`,
        );
      if (missing)
        log.warn(
          `${provider}: ${missing} logo(s) introuvable(s) ou illisible(s), revérifiés sous 30 jours`,
        );
    },
    preview: {
      list({ query, page }) {
        const key = textMatchKey(query);
        const matches = listShelfArtCatalogue().filter(({ name, aliases }) =>
          [name, ...(aliases ?? [])].some((label) =>
            textMatchKey(label).includes(key),
          ),
        );
        const pages = Math.ceil(matches.length / CATALOGUE_PREVIEW_PAGE_SIZE);
        const start =
          (Math.min(Math.max(1, page), Math.max(1, pages)) - 1) *
          CATALOGUE_PREVIEW_PAGE_SIZE;
        return cataloguePreviewPage(
          matches
            .slice(start, start + CATALOGUE_PREVIEW_PAGE_SIZE)
            .map(({ name, art }) => ({
              id: shelfArtFileKey(art.url),
              title: name,
              // Copie locale si elle existe, sinon l'image de la source.
              imageUrl: cachedPreview(art)
                ? `/api/admin/shelf-art/preview?id=${shelfArtFileKey(art.previewUrl || art.url)}`
                : art.previewUrl || art.url,
              details: [art.licenseName, ...art.tags].filter(
                (detail): detail is string => Boolean(detail),
              ),
            })),
          matches.length,
          page,
        );
      },
    },
  };
  return {
    catalog,
    listShelfArtCatalogue,
    async suggestShelfArt({ shelfName }: { shelfName: string }) {
      const key = textMatchKey(shelfName);
      const name = aliases[key] ?? key;
      return listShelfArtCatalogue()
        .filter((entry) =>
          [entry.name, ...(entry.aliases ?? [])].some(
            (label) => textMatchKey(label) === name,
          ),
        )
        .flatMap(({ art }) => {
          const id = shelfArtFileKey(art.url);
          const previewId = shelfArtFileKey(art.previewUrl || art.url);
          if (!existsSync(shelfArtFilePath(id, "originals")!)) return [];
          return [
            {
              ...art,
              url: `/api/shelves/art/file?id=${id}`,
              previewUrl: `/api/shelves/art/file?preview=1&id=${previewId}`,
            },
          ];
        });
    },
  };
}

/** Sonde de mapping d'une source qui ne sert que des visuels d'étagère. */
export function shelfArtMappingProbe(
  source: Pick<ReturnType<typeof localLogoCatalogue>, "listShelfArtCatalogue">,
  sample: { name: string; type: string },
) {
  return {
    mappingProbe: { sampleInput: sample.name, context: sample },
    runMappingProbe: async () =>
      listProbe(
        source
          .listShelfArtCatalogue()
          .filter(
            ({ name }) => textMatchKey(name) === textMatchKey(sample.name),
          )
          .map(({ name, art }) => ({ ...art, name })),
      ),
  };
}

function nextDownloadBatch(
  artwork: ShelfArtSuggestion[],
  size: number,
): ShelfArtSuggestion[] {
  const missing = new Map<string, ShelfArtSuggestion>();
  for (const art of artwork) {
    if (isAwaited(art)) missing.set(art.url, art);
  }
  const candidates = [...missing.values()];
  if (candidates.length <= size) return candidates;

  // Shift the starting point between hours so a broken file cannot starve the queue.
  const start = Math.floor(Date.now() / (60 * 60 * 1000)) % candidates.length;
  return [...candidates.slice(start), ...candidates.slice(0, start)].slice(
    0,
    size,
  );
}

/** Pas de copie locale, et la source ne l'a pas : rien à attendre. */
function isMissing(art: ShelfArtSuggestion): boolean {
  return !cachedPreview(art) && shelfArtKnownMissing(art.url);
}

/** Pas de copie locale, mais la source devrait pouvoir la donner. */
function isAwaited(art: ShelfArtSuggestion): boolean {
  return !cachedPreview(art) && !shelfArtKnownMissing(art.url);
}

function countUrls(
  artwork: readonly ShelfArtSuggestion[],
  matches: (art: ShelfArtSuggestion) => boolean,
): number {
  return new Set(artwork.filter(matches).map(({ url }) => url)).size;
}

function cachedPreview(art: ShelfArtSuggestion): string | null {
  const key = shelfArtFileKey(art.previewUrl || art.url);
  const preview = shelfArtFilePath(key, "previews")!;
  const original = shelfArtFilePath(shelfArtFileKey(art.url), "originals")!;
  return existsSync(preview) && existsSync(original) ? preview : null;
}

async function hasTransparentBackground(preview: string): Promise<boolean> {
  const { data, info } = await sharp(preview)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  let transparent = 0;
  let visible = 0;
  for (let index = 3; index < data.length; index += 4) {
    if (data[index] <= 16) transparent++;
    if (data[index] >= 128) visible++;
  }
  const pixels = info.width * info.height;
  return transparent >= pixels * 0.02 && visible >= pixels * 0.02;
}
