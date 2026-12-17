import { httpGet, type JsonObject } from "@/lib/http/httpClient";

import { createKeyHealthCheck } from "@/core/catalog/healthUtils";

import type { MetadataProviderAdapter } from "@/types/providerModule";
import {
  cleanSearchQuery,
  formatScore,
} from "@/core/enrich/search/searchUtils";
import { createTMDBResolver } from "./resolver";
import { getTMDBSuggestions } from "./suggestions";
import { TMDB_ORIGINALS, tmdbShelfArt } from "./shelfArt";
import { teardownMetadataWhen } from "@/core/catalog/teardownHelpers";
import { defineProvider } from "@/providers/shared/defineProvider";

const fetchFromTMDB = createTMDBResolver({
  formatScore,
  cleanSearchQuery,
});

export const tmdbModule = defineProvider({
  info: {
    id: "tmdb",
    label: "TMDB",
    types: ["movies"],
    nameDatabase: true,
    capabilities: [
      "identify",
      "rating",
      "ageRating",
      "cover",
      "description",
      "releaseDate",
      "duration",
      "people",
      "shelfArt",
    ],
    auth: { kind: "key", env: ["TMDB_API_KEY"], free: true },
    supplyMode: "api_live",
    shelfArtOrigins: [{ prefix: TMDB_ORIGINALS }],
    canonical: true,
    defaultLanguage: "fr",
    websiteUrl: "https://www.themoviedb.org/",
    apiKeyDashboardUrl: "https://www.themoviedb.org/settings/api",
    notes: "Films + séries (certifications = public conseillé).",
  },
  ...tmdbShelfArt,
  contributeGameBarcodeEnrichment: () => ({
    fetchMovieByTitle: (title) => fetchFromTMDB(title),
    movieByTitleSlot: "tmdb",
  }),
  evidence: {
    label: "TMDB",
    sourceWeight: 0.44,
    canonical: true,
    cleanCachedNames: true,
  },
  createMetadataAdapter() {
    return {
      id: "tmdb",
      async resolve({ name }) {
        return fetchFromTMDB(name);
      },
    } satisfies MetadataProviderAdapter;
  },
  suggestDatabaseTitles: ({ cleanedName }) => getTMDBSuggestions(cleanedName),
  healthCheck: createKeyHealthCheck(
    "tmdb",
    "TMDB",
    ["TMDB_API_KEY"],
    (key) => `https://api.themoviedb.org/3/configuration?api_key=${key}`,
  ),
  metadataSearch: (query) => fetchFromTMDB(query),
  buildTeardownMetadataTasks(ctx) {
    return teardownMetadataWhen(
      ctx,
      "TMDB",
      () => fetchFromTMDB(ctx.name),
      "movies",
    );
  },
  mappingProbe: {
    sampleInput: "Aladdin",
    context: { name: "Aladdin" },
  },
  collectMappingRawKeys: async () => {
    const key = readEnv("TMDB_API_KEY");
    if (!key) return [];
    try {
      const search = await httpGet<{ results?: JsonObject[] }>(
        "https://api.themoviedb.org/3/search/movie",
        {
          params: { query: "Aladdin", api_key: key, language: "fr-FR" },
          timeout: 8000,
        },
      );
      const id = search.data?.results?.[0]?.id;
      if (!id) return Object.keys(search.data?.results?.[0] || {});
      const details = await httpGet<JsonObject>(
        `https://api.themoviedb.org/3/movie/${id}`,
        {
          params: { api_key: key, language: "fr-FR" },
          timeout: 8000,
        },
      );
      return Object.keys(details.data || {});
    } catch {
      return [];
    }
  },
  barcodeLookupSlots: { tmdb: () => null },
  buildBarcodeSources(payload) {
    const hit = payload.tmdb;
    if (!hit?.title) return [];
    return [
      {
        mediaType: "movies",
        label: "TMDB",
        products: [
          { name: hit.title, coverUrl: hit.imageUrl },
          ...(hit.aliases || []).map((alias) => ({
            name: alias,
            coverUrl: hit.imageUrl,
            isAlias: true,
          })),
        ],
      },
    ];
  },
});

import type { BarcodeMetadataHit } from "@/core/identify/lookup/payload";
import { readEnv } from "@/lib/env";

// This module owns the `tmdb` barcode-lookup slot: it declares its type here
// and its empty value in `info.barcodeLookupSlots`, so core enumerates none.
declare module "@/core/identify/lookup/payload" {
  interface BarcodeLookupSlots {
    tmdb: BarcodeMetadataHit | null;
  }
}
