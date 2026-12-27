/**
 * Bleach Soul Card Battle (Bandai Carddass) — local multilingual catalogue.
 */
import { loadBleachRelations } from "./cardRelations";
import { colekaBleachPrices } from "./harvest/colekaPrices";
import { createEmptyLocalTcgProvider } from "@/providers/shared/cardCatalogue/createEmptyLocalTcgProvider";

import {
  BLEACH_SCB_EFFECT_PACK_ID,
  BLEACH_SCB_PACK_ID,
  BLEACH_SCB_PRINT_GAME,
  BLEACH_SCB_PROVIDER_ID,
} from "./pack";
import {
  BLEACH_SCB_CATALOGUE_SET_CODES,
  formatBleachScbReference,
  normalizeBleachScbSearchQuery,
} from "./printKey";
import {
  bleachScbPrintFacts,
  bleachScbSealedDistributionCitation,
} from "./sources/digCitations";
import { hubPack } from "./cataloguePack";
import { hubHooks } from "./catalogueHubHooks";

const built = createEmptyLocalTcgProvider({
  hub: hubPack,
  hubHooks,
  lineSpec: {
    providerId: BLEACH_SCB_PROVIDER_ID,
    providerLabel: "Bleach Soul Card Battle",
    catalogueLabel: "Bleach Soul Card Battle",
    catalogueAliases: [
      { label: "Bleach Carddass", language: "en" },
      { label: "Bleach JCC", language: "fr" },
      { label: "BLEACH ソウルカードバトル", language: "ja" },
    ],
    factLabel: "Bleach Soul Card Battle",
    packId: BLEACH_SCB_PACK_ID,
    effectPackId: BLEACH_SCB_EFFECT_PACK_ID,
    printGame: BLEACH_SCB_PRINT_GAME,
    cardRelations: { build: loadBleachRelations },
    catalogueSetCodes: BLEACH_SCB_CATALOGUE_SET_CODES,
    defaultLanguage: "ja",
    catalogLifecycle: "finished",
    listSetLanguages: ["ja", "fr"],
    searchPreferLanguage: "ja",
    formatReference: (set, number) => formatBleachScbReference(set, number),
    normalizeSearchQuery: normalizeBleachScbSearchQuery,
    probePrintKey: "bleachscb:s-002",
    syncHint: "Catalogue Sync (admin)",
    websiteUrl: "http://www.carddass.fr/bleach/",
    notes:
      "Bandai Soul Card Battle (Carddass) → `data/bleach/scb/`. Original JA (nikita S-/B-/E-/Z-) + FR (carddass.fr A/C/E/Z). Pas Union Arena ni Bleach TCG Score US.",
    printFacts: bleachScbPrintFacts,
    sealedCitation: bleachScbSealedDistributionCitation,
  },
  runPipeline: async (argv) => {
    const { runBleachScbPackPipeline } = await import(
      /* webpackIgnore: true */
      "./extract"
    );
    return runBleachScbPackPipeline(argv);
  },
});

export const bleachscbModule = {
  ...built.module,
  colekaPrices: colekaBleachPrices,
};
