import { teardownMetadataWhen } from "@/core/catalog/teardownHelpers";
import { metadataProbe } from "@/lib/dev/mappingProbe";
import {
  mappingRawKeysFromFetch,
  probeContextOrDefault,
} from "@/lib/dev/mappingRawKeys";
import { defineProvider } from "@/providers/shared/defineProvider";

import { fetchFromMobyGames } from "./resolver";
import { MOBYGAMES_LABEL, MOBYGAMES_PROVIDER_ID } from "./parse";

export { fetchFromMobyGames } from "./resolver";

const PROBE_SAMPLE = {
  name: "Professor Layton and the Diabolical Box",
  platform: "Nintendo DS",
};

export const mobygamesModule = defineProvider({
  info: {
    id: MOBYGAMES_PROVIDER_ID,
    label: MOBYGAMES_LABEL,
    factLabel: "Moby",
    minRequestIntervalMs: 1_100,
    rateLimited: true,
    types: ["games"],
    requiresTitleAlignment: true,
    capabilities: [
      "identify",
      "cover",
      "description",
      "screenshots",
      "releaseDate",
      "people",
      "players",
      "rating",
    ],
    auth: { kind: "scrape" },
    supplyMode: "scrape_cache",
    canonical: false,
    defaultLanguage: "en",
    isRealBoxCover: true,
    flatCoverScans: true,
    coverUrlHost: "cdn.mobygames.com",
    websiteUrl: "https://www.mobygames.com/",
    notes:
      "MobyGames — pages publiques HTML, recherche par titre seulement. Le fallback Byparr est utilisé pour les challenges Cloudflare; les réponses 429/503 ouvrent un circuit et ne sont pas rejouées.",
  },
  createMetadataAdapter: () => ({
    id: MOBYGAMES_PROVIDER_ID,
    async resolve({ name, platform, lookupQueries }) {
      const queries =
        lookupQueries && lookupQueries.length > 0
          ? lookupQueries
          : [String(name ?? "")];
      for (const query of queries) {
        const result = await fetchFromMobyGames(query, platform);
        if (result) return result;
      }
      return null;
    },
  }),
  metadataSearch: (query) => fetchFromMobyGames(query),
  buildTeardownMetadataTasks(ctx) {
    return teardownMetadataWhen(
      ctx,
      MOBYGAMES_LABEL,
      () => fetchFromMobyGames(ctx.name, ctx.platform),
      "games",
    );
  },
  mappingProbe: {
    sampleInput: PROBE_SAMPLE.name,
    context: PROBE_SAMPLE,
  },
  runMappingProbe: async () =>
    metadataProbe(
      await fetchFromMobyGames(PROBE_SAMPLE.name, PROBE_SAMPLE.platform),
    ),
  collectMappingRawKeys: async (context) => {
    const ctx = probeContextOrDefault(context, PROBE_SAMPLE);
    return mappingRawKeysFromFetch(() =>
      fetchFromMobyGames(ctx.name, ctx.platform ?? undefined),
    );
  },
});
