import { createMetadataHealthCheck } from "@/core/catalog/healthUtils";
import { teardownMetadataWhen } from "@/core/catalog/teardownHelpers";
import { metadataProbe } from "@/lib/dev/mappingProbe";
import { collectObjectMappingSignals } from "@/lib/dev/scrapeMappingSignals";
import { probeContextOrDefault } from "@/lib/dev/mappingRawKeys";
import { defineProvider } from "@/providers/shared/defineProvider";

import { ensureGameTdbIndex } from "./indexStore";
import { gametdbCatalog } from "./pipeline";
import { resolveGameTdbMetadata } from "./resolver";

const fetchFromGameTdb = (name: string, platform?: string | null) =>
  resolveGameTdbMetadata({ name, platform });

export const gametdbModule = defineProvider({
  info: {
    id: "gametdb",
    label: "GameTDB",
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
    ],
    auth: { kind: "none" },
    supplyMode: "local_catalog",
    catalogLifecycle: "living",
    canonical: false,
    defaultLanguage: "en",
    isRealBoxCover: true,
    flatCoverScans: true,
    coverUrlHost: "art.gametdb.com",
    websiteUrl: "https://www.gametdb.com/",
    notes:
      "Bases XML GameTDB (DS, 3DS, Wii/GameCube, Wii U, Switch, PS3) indexées en SQLite par la Sync catalogue. Une sortie par code produit (YHZP) avec son titre dans chaque langue, éditeur, développeur, date, genres, PEGI, joueurs ; jaquettes art.gametdb.com vérifiées avant usage. Écrit le code produit dans externalIds.productCode.",
  },
  catalog: gametdbCatalog,
  createMetadataAdapter: () => ({
    id: "gametdb",
    resolve: (ctx) => resolveGameTdbMetadata(ctx),
  }),
  metadataSearch: (query) => fetchFromGameTdb(query),
  healthCheck: createMetadataHealthCheck("gametdb", "GameTDB", async () => {
    const start = Date.now();
    const db = await ensureGameTdbIndex();
    return {
      ok: Boolean(db),
      latency: Date.now() - start,
      error: db ? null : "Index absent — Sync GameTDB depuis l'admin",
      configured: true,
    };
  }),
  testHandlers: {
    "gametdb-metadata": {
      label: "GameTDB - Metadata",
      kind: "metadata",
      run: (query) => fetchFromGameTdb(query),
    },
  },
  buildTeardownMetadataTasks(ctx) {
    return teardownMetadataWhen(
      ctx,
      "GameTDB",
      () => fetchFromGameTdb(ctx.name, ctx.platform),
      "games",
    );
  },
  mappingProbe: {
    sampleInput: "Mario Kart DS (Nintendo DS)",
    context: { name: "Mario Kart DS", platform: "Nintendo DS" },
  },
  runMappingProbe: async () =>
    metadataProbe(await fetchFromGameTdb("Mario Kart DS", "Nintendo DS")),
  collectMappingRawKeys: async (context) => {
    const ctx = probeContextOrDefault(context, {
      name: "Mario Kart DS",
      platform: "Nintendo DS",
    });
    return collectObjectMappingSignals(
      await fetchFromGameTdb(ctx.name, ctx.platform ?? undefined),
    );
  },
});

export { resolveGameTdbMetadata } from "./resolver";
