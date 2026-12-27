/**
 * Dragon Ball Heroes — local catalogue (JA official carddass.com).
 */
import { createEmptyLocalTcgProvider } from "@/providers/shared/cardCatalogue/createEmptyLocalTcgProvider";

import { loadDbhRelations } from "./cardRelations";
import {
  DBH_EFFECT_PACK_ID,
  DBH_PACK_ID,
  DBH_PRINT_GAME,
  DBH_PROVIDER_ID,
} from "./pack";
import {
  DBH_CATALOGUE_SET_CODES,
  formatDbhReference,
  normalizeDbhSearchQuery,
} from "./printKey";
import {
  dbhPrintFacts,
  dbhSealedDistributionCitation,
} from "./sources/digCitations";
import { hubPack } from "./cataloguePack";
import { hubHooks } from "./catalogueHubHooks";

const built = createEmptyLocalTcgProvider({
  hub: hubPack,
  hubHooks,
  lineSpec: {
    providerId: DBH_PROVIDER_ID,
    providerLabel: "Dragon Ball Heroes",
    catalogueLabel: "Dragon Ball Heroes",
    catalogueAliases: [
      { label: "スーパードラゴンボールヒーローズ", language: "ja" },
      { label: "Super Dragon Ball Heroes", language: "en" },
      { label: "SDBH", language: "en" },
    ],
    factLabel: "Dragon Ball Heroes",
    packId: DBH_PACK_ID,
    effectPackId: DBH_EFFECT_PACK_ID,
    printGame: DBH_PRINT_GAME,
    cardRelations: { build: loadDbhRelations },
    catalogueSetCodes: DBH_CATALOGUE_SET_CODES,
    defaultLanguage: "ja",
    listSetLanguages: ["ja"],
    searchPreferLanguage: "ja",
    formatReference: (set, number) => formatDbhReference(set, number),
    normalizeSearchQuery: normalizeDbhSearchQuery,
    probePrintKey: "dbh:h1-01",
    syncHint: "Catalogue Sync (admin)",
    websiteUrl: "https://www.carddass.com/dbh/cardlist/",
    notes:
      "Dragon Ball Heroes / Super DBH → `data/dragonball/heroes/`. Cardlist officiel JA carddass.com. Pas de trad EN inventée.",
    /**
     * Ligne close : MM6 (8 août 2024) est le dernier set annoncé, la série
     * continue sous « Dragon Ball Super Divers » (稼働決定 le 9 mai 2024).
     * https://www.carddass.com/dbh/sdbh_mm/news/notice02.php (relevé le
     * 2026-12-20). La Sync automatique la recontrôle de loin en loin.
     */
    catalogLifecycle: "finished",
    printFacts: dbhPrintFacts,
    sealedCitation: dbhSealedDistributionCitation,
  },
  runPipeline: async (argv) => {
    const { runDbhPackPipeline } = await import(
      /* webpackIgnore: true */
      "./extract"
    );
    return runDbhPackPipeline(argv);
  },
});

export const dbhModule = built.module;
