import {
  createMetadataHealthCheck,
  createUnconfiguredHealthCheck,
} from "@/core/catalog/healthUtils";
import { fetchFromIGDB, pingIGDB } from "./fetch";
import {
  mappingRawKeysFromFetch,
  probeContextOrDefault,
} from "@/lib/dev/mappingRawKeys";
import { getIGDBDatabaseSuggestions } from "./suggestions";
import { resolveWithLookupQueries } from "@/core/enrich/search/searchUtils";
import { extractTitleIntentYear } from "@/core/enrich/titles/intentYear";
import { defineProvider } from "@/providers/shared/defineProvider";

import type { MetadataResult } from "@/types/metadataProvider";
import { teardownMetadataWhen } from "@/core/catalog/teardownHelpers";
import { readEnv } from "@/lib/env";

export { fetchFromIGDB, getIGDBSuggestions, pingIGDB } from "./fetch";

export const igdbModule = defineProvider({
  info: {
    id: "igdb",
    label: "IGDB",
    // Documented 4 req/s ceiling.
    minRequestIntervalMs: 250,
    types: ["games"],
    nameDatabase: true,
    requiresTitleAlignment: true,
    capabilities: [
      "identify",
      "description",
      "rating",
      "ageRating",
      "cover",
      "screenshots",
      "releaseDate",
      "duration",
      "people",
    ],
    auth: {
      kind: "key",
      env: ["IGDB_CLIENT_ID", "IGDB_CLIENT_SECRET"],
      free: true,
    },
    supplyMode: "api_live",
    canonical: true,
    defaultLanguage: "en",
    // L'API `covers` ne sert que l'illustration de face, à plat.
    flatCoverScans: true,
    websiteUrl: "https://www.igdb.com/",
    apiKeyDashboardUrl: "https://dev.twitch.tv/console/apps",
  },
  evidence: {
    label: "IGDB",
    sourceWeight: 0.45,
    canonical: true,
  },
  createMetadataAdapter: () => ({
    id: "igdb",
    async resolve({ name, platform, lookupQueries }) {
      const intentYear = extractTitleIntentYear(name);
      return resolveWithLookupQueries(lookupQueries, name, (query) =>
        fetchFromIGDB(query, platform, { intentYear }),
      ) as Promise<MetadataResult | null>;
    },
  }),
  suggestDatabaseTitles: ({ name, cleanedName, platform }) =>
    getIGDBDatabaseSuggestions(name, cleanedName, platform),
  healthCheck: (() => {
    const clientId = readEnv("IGDB_CLIENT_ID");
    const clientSecret = readEnv("IGDB_CLIENT_SECRET");
    if (!clientId || !clientSecret) {
      return createUnconfiguredHealthCheck(
        "igdb",
        "IGDB",
        "IGDB_CLIENT_ID / IGDB_CLIENT_SECRET missing",
      );
    }
    return createMetadataHealthCheck("igdb", "IGDB", async () => {
      const result = await pingIGDB();
      return {
        ok: result.ok,
        latency: result.latency,
        error: result.error ?? null,
      };
    });
  })(),
  metadataSearch: (query) => fetchFromIGDB(query),
  buildTeardownMetadataTasks(ctx) {
    return teardownMetadataWhen(
      ctx,
      "IGDB",
      () => fetchFromIGDB(ctx.name, ctx.platform),
      "games",
    );
  },
  mappingProbe: {
    sampleInput: "Hades",
    context: { name: "Hades" },
  },
  collectMappingRawKeys: async (context) => {
    const ctx = probeContextOrDefault(context, { name: "Hades" });
    return mappingRawKeysFromFetch(() => fetchFromIGDB(ctx.name));
  },
});
