import { metadataProbe } from "@/lib/dev/mappingProbe";
import { collectObjectMappingSignals } from "@/lib/dev/scrapeMappingSignals";
import { probeContextOrDefault } from "@/lib/dev/mappingRawKeys";
import { defineProvider } from "@/providers/shared/defineProvider";

import { NESCARTDB_ORIGIN } from "./fetch";
import { NESCARTDB_ID, fetchFromNesCartDb } from "./resolver";

const SAMPLE = { name: "Batman", platform: "nes" };

export const nescartdbModule = defineProvider({
  info: {
    id: NESCARTDB_ID,
    label: "NesCartDB",
    types: ["games"],
    capabilities: ["identify", "cover"],
    auth: { kind: "scrape" },
    supplyMode: "scrape_cache",
    canonical: false,
    isSecondary: true,
    requiresTitleAlignment: true,
    defaultLanguage: "en",
    gameMediaGallerySource: true,
    // Photos à plat de la cartouche (le dessus), jamais des rendus 3D.
    flatCoverScans: true,
    // Petit site bénévole : ses images sont copiées, jamais liées. Aussi
    // aucun hôte d'image déclaré.
    localImageCopyOnly: true,
    websiteUrl: `${NESCARTDB_ORIGIN}/`,
    notes:
      "NesCartDB — photo du dessus des cartouches NES (étiquette de tranche) par édition. Usage personnel : images copiées localement, avec lien vers la fiche.",
  },
  createMetadataAdapter: () => ({
    id: NESCARTDB_ID,
    async resolve({ name, platform, lookupQueries }) {
      return fetchFromNesCartDb([name, ...(lookupQueries ?? [])], platform);
    },
  }),
  metadataSearch: (query) => fetchFromNesCartDb([query], SAMPLE.platform),
  mappingProbe: { sampleInput: SAMPLE.name, context: SAMPLE },
  runMappingProbe: async () =>
    metadataProbe(await fetchFromNesCartDb([SAMPLE.name], SAMPLE.platform)),
  collectMappingRawKeys: async (context) => {
    const ctx = probeContextOrDefault(context, SAMPLE);
    return collectObjectMappingSignals(
      await fetchFromNesCartDb([ctx.name], ctx.platform),
    );
  },
});
