import { metadataProbe } from "@/lib/dev/mappingProbe";
import { collectObjectMappingSignals } from "@/lib/dev/scrapeMappingSignals";
import { probeContextOrDefault } from "@/lib/dev/mappingRawKeys";
import { defineProvider } from "@/providers/shared/defineProvider";

import { ATARIAGE_ORIGIN } from "./fetch";
import { ATARIAGE_ID, fetchFromAtariAge } from "./resolver";

export { fetchFromAtariAge } from "./resolver";

const SAMPLE = { name: "River Raid", platform: "atari2600" };

export const atariageModule = defineProvider({
  info: {
    id: ATARIAGE_ID,
    label: "AtariAge",
    types: ["games"],
    capabilities: ["identify", "cover"],
    auth: { kind: "scrape" },
    supplyMode: "scrape_cache",
    canonical: false,
    isSecondary: true,
    requiresTitleAlignment: true,
    defaultLanguage: "en",
    gameMediaGallerySource: true,
    // Scans à plat de la cartouche (face et tranche), jamais des rendus 3D.
    flatCoverScans: true,
    // Conditions du site : pas de lien direct vers ses images. Aussi aucun
    // hôte d'image déclaré : le navigateur n'affiche jamais l'original.
    localImageCopyOnly: true,
    websiteUrl: `${ATARIAGE_ORIGIN}/`,
    notes:
      "AtariAge — scans des cartouches Atari 2600 par variante d'étiquette : face et étiquette de tranche (le dessus). Usage personnel non commercial : images copiées localement, créditées « © AtariAge » avec lien vers la fiche.",
  },
  createMetadataAdapter: () => ({
    id: ATARIAGE_ID,
    async resolve({ name, platform, lookupQueries }) {
      return fetchFromAtariAge([name, ...(lookupQueries ?? [])], platform);
    },
  }),
  metadataSearch: (query) => fetchFromAtariAge([query], SAMPLE.platform),
  mappingProbe: { sampleInput: SAMPLE.name, context: SAMPLE },
  runMappingProbe: async () =>
    metadataProbe(await fetchFromAtariAge([SAMPLE.name], SAMPLE.platform)),
  collectMappingRawKeys: async (context) => {
    const ctx = probeContextOrDefault(context, SAMPLE);
    return collectObjectMappingSignals(
      await fetchFromAtariAge([ctx.name], ctx.platform),
    );
  },
});
