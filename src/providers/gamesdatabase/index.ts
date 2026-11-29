import { teardownMetadataWhen } from "@/core/catalog/teardownHelpers";
import { metadataProbe } from "@/lib/dev/mappingProbe";
import {
  mappingRawKeysFromFetch,
  probeContextOrDefault,
} from "@/lib/dev/mappingRawKeys";
import { defineProvider } from "@/providers/shared/defineProvider";

import { GAMESDATABASE_INTERVAL_MS, GAMESDATABASE_URL } from "./fetch";
import {
  fetchFromGamesDatabase,
  GAMESDATABASE_ID,
  GAMESDATABASE_LABEL,
} from "./resolver";

const sample = {
  name: "Super Mario World",
  platform: "SNES",
};

export const gamesdatabaseModule = defineProvider({
  info: {
    id: GAMESDATABASE_ID,
    label: GAMESDATABASE_LABEL,
    types: ["games"],
    capabilities: [
      "identify",
      "cover",
      "description",
      "screenshots",
      "releaseDate",
      "people",
    ],
    auth: { kind: "scrape" },
    supplyMode: "scrape_cache",
    canonical: false,
    defaultLanguage: "en",
    requiresTitleAlignment: true,
    isRealBoxCover: true,
    flatCoverScans: true,
    rateLimited: true,
    minRequestIntervalMs: GAMESDATABASE_INTERVAL_MS,
    coverUrlHost: new URL(GAMESDATABASE_URL).hostname,
    websiteUrl: GAMESDATABASE_URL,
  },
  createMetadataAdapter: () => ({
    id: GAMESDATABASE_ID,
    async resolve({ name, platform, lookupQueries }) {
      for (const query of lookupQueries?.length ? lookupQueries : [name]) {
        const result = await fetchFromGamesDatabase(query, platform);
        if (result) return result;
      }
      return null;
    },
  }),
  metadataSearch: fetchFromGamesDatabase,
  buildTeardownMetadataTasks: (ctx) =>
    teardownMetadataWhen(
      ctx,
      GAMESDATABASE_LABEL,
      () => fetchFromGamesDatabase(ctx.name, ctx.platform),
      "games",
    ),
  mappingProbe: { sampleInput: sample.name, context: sample },
  runMappingProbe: async () =>
    metadataProbe(await fetchFromGamesDatabase(sample.name, sample.platform)),
  collectMappingRawKeys: (context) => {
    const ctx = probeContextOrDefault(context, sample);
    return mappingRawKeysFromFetch(() =>
      fetchFromGamesDatabase(ctx.name, ctx.platform),
    );
  },
});
