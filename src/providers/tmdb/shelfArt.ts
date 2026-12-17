import { cleanSearchQuery } from "@/core/enrich/search/searchUtils";
import { shelfArtImportUrl } from "@/core/catalog/shelfArtFiles";
import { readEnv } from "@/lib/env";
import { httpGet } from "@/lib/http/httpClient";
import type {
  ShelfArtCatalogueEntry,
  ProviderModule,
} from "@/types/providerModule";

import {
  fetchTMDBImages,
  parseTMDBSeriesIntent,
  pickBestTMDBMatch,
  type TMDBSearchResult,
} from "./resolver";

type MediaType = "movie" | "tv";
type SearchHit = TMDBSearchResult & {
  media_type: MediaType;
  original_language?: string;
  release_date?: string;
  first_air_date?: string;
};

/** Originaux : les seules images que l'app importe de TMDB. */
export const TMDB_ORIGINALS = "https://image.tmdb.org/t/p/original/";
const imageHost = "https://image.tmdb.org/t/p";
const pathPattern = /^\/[A-Za-z0-9_-]+\.(?:png|svg|webp)$/i;
const cacheTtlMs = 30 * 60 * 1000;

async function findTitles(query: string, apiKey: string, signal?: AbortSignal) {
  const endpoint = query ? "search/multi" : "trending/all/week";
  const { data } = await httpGet<{ results?: SearchHit[] }>(
    `https://api.themoviedb.org/3/${endpoint}`,
    {
      params: {
        api_key: apiKey,
        language: "fr-FR",
        include_adult: false,
        ...(query ? { query } : {}),
      },
      cacheTtlMs,
      signal,
    },
  );
  return (data.results ?? []).filter(
    (hit) =>
      Number.isSafeInteger(hit.id) &&
      hit.id > 0 &&
      (hit.media_type === "movie" || hit.media_type === "tv"),
  );
}

function languageRank(language?: string | null, original?: string): number {
  if (language === "fr") return 0;
  if (!language) return 1;
  if (language === original) return 2;
  return language === "en" ? 3 : 4;
}

async function listTitleLogos(
  hit: SearchHit,
  limit: number,
  signal?: AbortSignal,
) {
  const title =
    hit.title || hit.name || hit.original_title || hit.original_name;
  if (!title) return [];
  const original = hit.original_title || hit.original_name;
  const year = (hit.release_date || hit.first_air_date)?.slice(0, 4);
  const name = year ? `${title} (${year})` : title;
  const { logos = [] } = await fetchTMDBImages(hit.media_type, hit.id, {
    signal,
    cacheTtlMs,
  });
  const result: ShelfArtCatalogueEntry[] = [];
  const seen = new Set<string>();
  const ordered = logos
    .filter(({ file_path }) => pathPattern.test(file_path))
    .sort(
      (a, b) =>
        languageRank(a.iso_639_1, hit.original_language) -
          languageRank(b.iso_639_1, hit.original_language) ||
        (b.vote_average ?? 0) - (a.vote_average ?? 0),
    );
  for (const logo of ordered) {
    if (seen.has(logo.file_path)) continue;
    seen.add(logo.file_path);
    const url = `${TMDB_ORIGINALS}${logo.file_path.slice(1)}`;
    const language = logo.iso_639_1?.toUpperCase();
    result.push({
      name,
      aliases: original && original !== title ? [original] : undefined,
      art: {
        url,
        previewUrl: `${imageHost}/w300${logo.file_path}`,
        importUrl: shelfArtImportUrl(url),
        sourceUrl: `https://www.themoviedb.org/${hit.media_type}/${hit.id}`,
        kind: "logo",
        label: language ? `${name} · ${language}` : name,
        tags: language ? [logo.iso_639_1!] : [],
        width: logo.width,
        height: logo.height,
        provider: "tmdb",
        providerLabel: "TMDB",
      },
    });
    if (result.length >= limit) break;
  }
  return result;
}

async function listLogos(
  hits: SearchHit[],
  limit: number,
  signal?: AbortSignal,
) {
  const results = await Promise.allSettled(
    hits.map((hit) => listTitleLogos(hit, limit, signal)),
  );
  signal?.throwIfAborted();
  const successful = results.flatMap((result) =>
    result.status === "fulfilled" ? [result.value] : [],
  );
  if (results.length && !successful.length)
    throw new Error("TMDB images unavailable");
  return successful.flat();
}

export const tmdbShelfArt: Pick<
  ProviderModule,
  "suggestShelfArt" | "openRemoteShelfArtCatalogue"
> = {
  async suggestShelfArt({ shelfName, shelfType, signal }) {
    const key = readEnv("TMDB_API_KEY");
    if (shelfType !== "movies" || !key || !shelfName.trim()) return [];
    const intent = parseTMDBSeriesIntent(shelfName, cleanSearchQuery);
    const query = intent.isSeriesLike ? intent.searchTitle : shelfName.trim();
    const hits = await findTitles(query, key, signal);
    const kinds: MediaType[] = intent.isSeriesLike ? ["tv"] : ["movie", "tv"];
    const matched = kinds.flatMap(
      (kind) =>
        pickBestTMDBMatch(
          query,
          hits.filter((hit) => hit.media_type === kind),
        ) ?? [],
    );
    return (await listLogos(matched, 4, signal)).map(({ art }) => art);
  },

  async openRemoteShelfArtCatalogue(query, options) {
    if (options?.active === false)
      return { count: 0, total: 0, read: () => [] };
    const key = readEnv("TMDB_API_KEY");
    if (!key) throw new Error("TMDB API key unavailable");
    const hits = await findTitles(query.trim(), key, options?.signal);
    const entries = await listLogos(hits.slice(0, 8), 6, options?.signal);
    return {
      count: entries.length,
      total: entries.length,
      read: (offset, limit) => entries.slice(offset, offset + limit),
    };
  },
};
