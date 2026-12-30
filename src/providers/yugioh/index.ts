/**
 * Yu-Gi-Oh! — ligne catalogue locale (vide jusqu'à la moisson).
 */
import { apkStoreClient } from "@/providers/shared/apkStoreClient";
import { createEmptyLocalTcgProvider } from "@/providers/shared/cardCatalogue/createEmptyLocalTcgProvider";
import { fullsetSetLabel } from "@/providers/shared/fullset/setLabels";

import {
  YUGIOH_EFFECT_PACK_ID,
  YUGIOH_PACK_ID,
  YUGIOH_PRINT_GAME,
  YUGIOH_PROVIDER_ID,
} from "./pack";
import { formatYugiohReference, normalizeYugiohSearchQuery } from "./printKey";
import {
  ccgtraderSetInfo,
  ccgtraderSetSortKey,
} from "@/providers/shared/ccgtrader/setIndex";
import { loadYugiohRelations } from "./cardRelations";
import { decorateYugiohCandidate } from "./foil/foilIndex";
import { hubPack } from "./cataloguePack";
import { hubHooks } from "./catalogueHubHooks";
import { yugiohNeuronPrintFacts } from "./sources/neuron/printFacts";

const built = createEmptyLocalTcgProvider({
  hub: hubPack,
  hubHooks,
  lineSpec: {
    providerId: YUGIOH_PROVIDER_ID,
    providerLabel: "Yu-Gi-Oh!",
    catalogueLabel: "Yu-Gi-Oh!",
    factLabel: "Yu-Gi-Oh!",
    packId: YUGIOH_PACK_ID,
    effectPackId: YUGIOH_EFFECT_PACK_ID,
    printGame: YUGIOH_PRINT_GAME,
    /** TCG original language is English; FR via YGOPRODeck + ScanFlip. */
    defaultLanguage: "en",
    catalogLifecycle: "living",
    listSetLanguages: ["en", "fr"],
    formatReference: (cardType, number, _grouping, _language, setCode) =>
      formatYugiohReference(setCode ?? cardType, number),
    normalizeSearchQuery: normalizeYugiohSearchQuery,
    setLabel: (code, language) =>
      fullsetSetLabel(YUGIOH_PACK_ID, code, language) ??
      ccgtraderSetInfo(YUGIOH_PACK_ID, code)?.name ??
      code.trim().toUpperCase(),
    // Ordre chronologique d'après CCG Trader (sets reliés par Fullset.fr).
    setSortKey: (code) => ccgtraderSetSortKey(YUGIOH_PACK_ID, code),
    cardRelations: { build: loadYugiohRelations },
    decorateCandidate: (candidate, row) =>
      decorateYugiohCandidate(candidate, row),
    // Texte d'effet officiel de Konami (Neuron), par langue, sur la fiche.
    printFacts: (row) => yugiohNeuronPrintFacts(row),
    syncHint: "Catalogue Sync (admin)",
    websiteUrl: "https://www.db.yugioh-card.com/yugiohdb/",
    archiveSites: {
      later: ["ygoprodeck.com", "yugioh-card.com"],
      never: ["scanflip.fr", "lerepairedudragon.fr", "konami", "konami.net"],
    },
    notes:
      "Yu-Gi-Oh! TCG → `data/yugioh/`. YGOPRODeck (EN+FR names, images) + ScanFlip FR (codes LDD-F…). Fullset.fr libellés FR set (pack_documents). Konami Neuron sans API publique.",
  },
  runPipeline: async (argv) => {
    const { withCardnexusPackFacesStep } = await import(
      /* webpackIgnore: true */
      "@/providers/commerce/cardnexus/fillPackFaces"
    );
    const { runYugiohPackPipeline } = await import(
      /* webpackIgnore: true */
      "./extract"
    );
    return withCardnexusPackFacesStep(
      { packId: YUGIOH_PACK_ID, printGame: YUGIOH_PRINT_GAME },
      runYugiohPackPipeline,
    )(argv);
  },
});

/** La Sync pose d'abord Master Duel, d'où viennent les finitions (ADR-026). */
export const yugiohModule = built.line.attachCatalog({
  ...built.catalog,
  ensureClient: apkStoreClient(YUGIOH_PACK_ID),
});
