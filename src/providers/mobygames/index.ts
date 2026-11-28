import {
  createMetadataHealthCheck,
  createUnconfiguredHealthCheck,
} from "@/core/catalog/healthUtils";
import { teardownMetadataWhen } from "@/core/catalog/teardownHelpers";
import { metadataProbe, probeErrorResult } from "@/lib/dev/mappingProbe";
import {
  mappingRawKeysFromFetch,
  probeContextOrDefault,
} from "@/lib/dev/mappingRawKeys";
import { defineProvider } from "@/providers/shared/defineProvider";
import type { ProviderHealthCheck } from "@/types/providerModule";

import {
  getMobyGamesApiKey,
  MOBYGAMES_API_KEY_ENV,
  pingMobyGames,
} from "./fetch";
import { MOBYGAMES_LABEL, MOBYGAMES_PROVIDER_ID } from "./parse";
import { isMobyGamesQuotaBlocked } from "./quota";
import { fetchFromMobyGames } from "./resolver";

export { fetchFromMobyGames } from "./resolver";

const PROBE_SAMPLE = { name: "The X-Files Game", platform: "PlayStation" };

/** Clé lue au `run()`, pas à l'import : ajouter la clé suffit, sans redémarrage du registre. */
const mobyGamesHealthCheck: ProviderHealthCheck = {
  providerId: MOBYGAMES_PROVIDER_ID,
  run() {
    if (!getMobyGamesApiKey()) {
      return createUnconfiguredHealthCheck(
        MOBYGAMES_PROVIDER_ID,
        MOBYGAMES_LABEL,
        `${MOBYGAMES_API_KEY_ENV} missing`,
      ).run();
    }
    return createMetadataHealthCheck(
      MOBYGAMES_PROVIDER_ID,
      MOBYGAMES_LABEL,
      async () => {
        const result = await pingMobyGames();
        return { ...result, error: result.error ?? null };
      },
    ).run();
  },
};

export const mobygamesModule = defineProvider({
  info: {
    id: MOBYGAMES_PROVIDER_ID,
    label: MOBYGAMES_LABEL,
    factLabel: "Moby",
    // Doc API : 1 requête / seconde au plus, 720 / heure.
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
    auth: { kind: "key", env: [MOBYGAMES_API_KEY_ENV], free: false },
    supplyMode: "api_live",
    canonical: false,
    defaultLanguage: "en",
    // Scans de boîtes réelles, groupés par pays de sortie.
    isRealBoxCover: true,
    coverUrlHost: "mobygames.com",
    websiteUrl: "https://www.mobygames.com/",
    apiKeyDashboardUrl: "https://www.mobygames.com/info/api/",
    mappingProbeConfigHint: `${MOBYGAMES_API_KEY_ENV} missing — MobyPro subscription, key on mobygames.com/info/api/`,
    notes:
      "MobyGames — jaquettes scannées par pays (recto, verso, support), captures, sociétés par sortie. API MobyPro payante, usage perso autorisé.",
  },
  isMetadataQuotaBlocked: isMobyGamesQuotaBlocked,
  createMetadataAdapter: () => ({
    id: MOBYGAMES_PROVIDER_ID,
    async resolve({ name, platform }) {
      return fetchFromMobyGames(name, platform);
    },
  }),
  healthCheck: mobyGamesHealthCheck,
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
  runMappingProbe: async () => {
    if (isMobyGamesQuotaBlocked()) {
      return probeErrorResult(
        "MobyGames API quota exceeded — lookups pause for 1 hour",
        "blocked",
      );
    }
    const ping = await pingMobyGames();
    if (!ping.ok) {
      const error = ping.error ?? "MobyGames unreachable";
      const blocked =
        isMobyGamesQuotaBlocked() || /missing|401|quota/i.test(error);
      return probeErrorResult(error, blocked ? "blocked" : "error");
    }
    return metadataProbe(
      await fetchFromMobyGames(PROBE_SAMPLE.name, PROBE_SAMPLE.platform),
    );
  },
  collectMappingRawKeys: async (context) => {
    const ctx = probeContextOrDefault(context, PROBE_SAMPLE);
    return mappingRawKeysFromFetch(() =>
      fetchFromMobyGames(ctx.name, ctx.platform ?? undefined),
    );
  },
});
