import { teardownMetadataWhen } from "@/core/catalog/teardownHelpers";
import { metadataProbe } from "@/lib/dev/mappingProbe";
import { collectObjectMappingSignals } from "@/lib/dev/scrapeMappingSignals";
import { probeContextOrDefault } from "@/lib/dev/mappingRawKeys";
import { defineProvider } from "@/providers/shared/defineProvider";

import type { MetadataResult } from "@/types/metadataProvider";

import {
  fetchFromLaunchBox,
  fetchFromLaunchBoxWithLookupQueries,
} from "./resolver";
import { launchboxCatalog } from "./pipeline";
import { launchBoxShelfArt } from "./shelfArt";

export const launchboxModule = defineProvider({
  info: {
    id: "launchbox",
    label: "LaunchBox",
    // Local SQLite FTS: parallel reads help, but not unbounded.
    maxConcurrentRequests: 2,
    types: ["games"],
    requiresTitleAlignment: true,
    capabilities: [
      "identify",
      "description",
      "releaseDate",
      "people",
      "players",
      "cover",
      "screenshots",
      "shelfArt",
    ],
    auth: { kind: "none" },
    shelfArtOrigins: [{ prefix: "https://images.launchbox-app.com/" }],
    supplyMode: "local_catalog",
    catalogLifecycle: "living",
    canonical: true,
    defaultLanguage: "en",
    isRealBoxCover: true,
    // Types d'image distincts : « Box - Front » / « Cart - Front » (à plat)
    // vs « Box - 3D » / « Cart - 3D ».
    flatCoverScans: true,
    websiteUrl: "https://gamesdb.launchbox-app.com/",
    notes:
      "Base communautaire LaunchBox (Metadata.zip). Index SQLite local (admin Local indexes / worker catalog) — pas de download au scan. Jeux, joueurs max, titres régionaux, images. Enrichissement par titre — pas de barcode GTIN. Tourne en pass API pour ne pas être sauté quand ScreenScraper/IGDB ont déjà titre+cover.",
  },
  ...launchBoxShelfArt,
  catalog: launchboxCatalog,
  createMetadataAdapter: () => ({
    id: "launchbox",
    async resolve({ name, platform, lookupQueries, signal }) {
      return (await fetchFromLaunchBoxWithLookupQueries(
        name,
        platform,
        lookupQueries,
        signal,
      )) as MetadataResult | null;
    },
  }),
  metadataSearch: (query) => fetchFromLaunchBoxWithLookupQueries(query),
  buildTeardownMetadataTasks(ctx) {
    return teardownMetadataWhen(
      ctx,
      "LaunchBox",
      () => fetchFromLaunchBoxWithLookupQueries(ctx.name, ctx.platform),
      "games",
    );
  },
  mappingProbe: {
    sampleInput: "GoldenEye: Rogue Agent (PlayStation 2)",
    context: {
      name: "GoldenEye: Rogue Agent",
      platform: "PlayStation 2",
    },
  },
  runMappingProbe: async () => {
    const metadata = await fetchFromLaunchBox(
      "GoldenEye: Rogue Agent",
      "PlayStation 2",
    );
    return metadataProbe(metadata);
  },
  collectMappingRawKeys: async (context) => {
    const ctx = probeContextOrDefault(context, {
      name: "GoldenEye: Rogue Agent",
      platform: "PlayStation 2",
    });
    const metadata = await fetchFromLaunchBox(
      ctx.name,
      ctx.platform ?? undefined,
    );
    return collectObjectMappingSignals(metadata);
  },
});
