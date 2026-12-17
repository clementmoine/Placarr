/**
 * Visuels d'étagère des corpus locaux, pour la page d'administration.
 *
 * Le cœur ne nomme aucune source : il lit chaque provider qui déclare
 * `listShelfArtCatalogue` et dit, pour chaque visuel, si son aperçu et son
 * original sont déjà téléchargés (`syncShelfArtFiles`).
 */
import { readdirSync } from "node:fs";
import path from "node:path";

import { textMatchKey } from "@/lib/text/fold";
import { dataRoot } from "@/lib/runtimeData";
import type {
  ProviderModule,
  ShelfArtCatalogueEntry,
  ShelfArtSuggestion,
} from "@/types/providerModule";

import { PROVIDER_MODULES } from "./catalog";
import { shelfArtFileKey } from "./shelfArtFiles";

const PAGE_SIZE = 24;

type LocalShelfArtEntry = Pick<
  ShelfArtSuggestion,
  "kind" | "provider" | "providerLabel" | "sourceUrl" | "author"
> & {
  name: string;
  aliases?: readonly string[];
  preview: string | null;
  file: string | null;
  publishedPreview: boolean;
};

export type LocalShelfArtSource = {
  id: string;
  label: string;
  count: number;
  downloaded: number;
  remote?: true;
  live?: true;
  syncable?: false;
  /** Corpus illisible (pas encore synchronisé, fichier corrompu…). */
  unavailable?: true;
};

export type LocalShelfArtPage = {
  entries: LocalShelfArtEntry[];
  total: number;
  page: number;
  pages: number;
  sources: LocalShelfArtSource[];
};

function entry(
  { name, aliases, art }: ShelfArtCatalogueEntry,
  previews: Set<string>,
  originals: Set<string>,
  remote = false,
): LocalShelfArtEntry {
  const { kind, provider, providerLabel, sourceUrl, author } = art;
  const preview = shelfArtFileKey(art.previewUrl || art.url);
  const original = shelfArtFileKey(art.url);
  return {
    name,
    ...(aliases?.length ? { aliases } : {}),
    kind,
    provider,
    providerLabel,
    sourceUrl,
    author,
    publishedPreview: art.url === art.previewUrl,
    preview: remote
      ? art.previewUrl || art.url
      : previews.has(`${preview}.webp`)
        ? `/api/admin/shelf-art/preview?id=${preview}`
        : null,
    file:
      !remote && originals.has(`${original}.img`)
        ? `/api/admin/shelf-art/preview?original=1&id=${original}`
        : null,
  };
}

function localFilenames(kind: "previews" | "originals"): Set<string> {
  try {
    return new Set(readdirSync(path.join(dataRoot(), "shelf-art", kind)));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return new Set();
    throw error;
  }
}

export async function listLocalShelfArt(
  input: {
    query: string;
    source: string | null;
    page: number;
    signal?: AbortSignal;
  },
  modules: readonly ProviderModule[] = PROVIDER_MODULES,
): Promise<LocalShelfArtPage> {
  const catalogues = modules.filter((module) => module.listShelfArtCatalogue);
  const remoteModules = modules.filter(
    (module) => module.openRemoteShelfArtCatalogue,
  );
  const source = [...catalogues, ...remoteModules].some(
    ({ info }) => info.id === input.source,
  )
    ? input.source
    : null;
  const [remoteCatalogues, read] = await Promise.all([
    Promise.allSettled(
      remoteModules.map(async (module) => {
        const active = !source || source === module.info.id;
        return module.openRemoteShelfArtCatalogue!(active ? input.query : "", {
          active,
          signal: input.signal,
        });
      }),
    ),
    Promise.allSettled(
      catalogues.map(async (module) => module.listShelfArtCatalogue!()),
    ),
  ]);
  const previews = localFilenames("previews");
  const originals = localFilenames("originals");

  const sources: LocalShelfArtSource[] = [];
  const all: LocalShelfArtEntry[] = [];
  catalogues.forEach((module, index) => {
    const outcome = read[index];
    const entries =
      outcome.status === "fulfilled"
        ? outcome.value.map((item) => entry(item, previews, originals))
        : [];
    sources.push({
      id: module.info.id,
      label: module.info.label,
      count: entries.length,
      downloaded: entries.filter((art) => art.file && art.preview).length,
      ...(outcome.status === "rejected" ? { unavailable: true as const } : {}),
    });
    all.push(...entries);
  });

  remoteModules.forEach(({ info, catalog }, index) => {
    const result = remoteCatalogues[index];
    sources.push({
      id: info.id,
      label: info.label,
      count: result.status === "fulfilled" ? result.value.count : 0,
      downloaded: 0,
      remote: true,
      ...(info.supplyMode === "api_live" ? { live: true as const } : {}),
      ...(!catalog ? { syncable: false as const } : {}),
      ...(result.status === "rejected" ? { unavailable: true as const } : {}),
    });
  });
  const query = textMatchKey(input.query);
  const matches = all
    .filter(
      ({ name, aliases, provider }) =>
        (!source || source === provider) &&
        [name, ...(aliases ?? [])].some((label) =>
          textMatchKey(label).includes(query),
        ),
    )
    .sort((a, b) => a.name.localeCompare(b.name, "fr"));
  const remoteMatches = remoteCatalogues.flatMap((result, index) =>
    result.status === "fulfilled" &&
    (!source || remoteModules[index].info.id === source)
      ? [result.value]
      : [],
  );
  const total =
    matches.length +
    remoteMatches.reduce((sum, catalogue) => sum + catalogue.total, 0);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(input.page, pages);
  const offset = (page - 1) * PAGE_SIZE;
  const entries = matches.slice(offset, offset + PAGE_SIZE);
  let remoteOffset = Math.max(0, offset - matches.length);
  for (const catalogue of remoteMatches) {
    if (entries.length >= PAGE_SIZE) break;
    if (remoteOffset < catalogue.total) {
      entries.push(
        ...catalogue
          .read(remoteOffset, PAGE_SIZE - entries.length)
          .map((item) => entry(item, previews, originals, true)),
      );
    }
    remoteOffset = Math.max(0, remoteOffset - catalogue.total);
  }

  return { entries, total, page, pages, sources };
}
