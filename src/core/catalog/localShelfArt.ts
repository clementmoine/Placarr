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
  preview: string | null;
  file: string | null;
  publishedPreview: boolean;
};

export type LocalShelfArtSource = {
  id: string;
  label: string;
  count: number;
  downloaded: number;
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
  { name, art }: ShelfArtCatalogueEntry,
  previews: Set<string>,
  originals: Set<string>,
): LocalShelfArtEntry {
  const { kind, provider, providerLabel, sourceUrl, author } = art;
  const preview = shelfArtFileKey(art.previewUrl || art.url);
  const original = shelfArtFileKey(art.url);
  return {
    name,
    kind,
    provider,
    providerLabel,
    sourceUrl,
    author,
    publishedPreview: art.url === art.previewUrl,
    preview: previews.has(`${preview}.webp`)
      ? `/api/admin/shelf-art/preview?id=${preview}`
      : null,
    file: originals.has(`${original}.img`)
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
  input: { query: string; source: string | null; page: number },
  modules: readonly ProviderModule[] = PROVIDER_MODULES,
): Promise<LocalShelfArtPage> {
  const catalogues = modules.filter(
    (module) => typeof module.listShelfArtCatalogue === "function",
  );
  const read = await Promise.allSettled(
    catalogues.map(async (module) => module.listShelfArtCatalogue!()),
  );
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

  const source = sources.some(({ id }) => id === input.source)
    ? input.source
    : null;
  const query = textMatchKey(input.query);
  const matches = all
    .filter(
      ({ name, provider }) =>
        (!source || source === provider) && textMatchKey(name).includes(query),
    )
    .sort((a, b) => a.name.localeCompare(b.name, "fr"));
  const pages = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
  const page = Math.min(input.page, pages);
  const offset = (page - 1) * PAGE_SIZE;

  return {
    entries: matches.slice(offset, offset + PAGE_SIZE),
    total: matches.length,
    page,
    pages,
    sources,
  };
}
