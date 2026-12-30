/**
 * Naruto Kayou — cartes à collectionner (CN / modern), checklist narutocards.ca.
 *
 * Autre produit que Mythos (TCG jouable CICABOOM) et que le Carddass Bandai.
 */
import { createEmptyLocalTcgProvider } from "@/providers/shared/cardCatalogue/createEmptyLocalTcgProvider";
import { artOrientationForPackPrint } from "@/providers/shared/cardCatalogue/cardsIndexOrientation";
import type { FoilPlayroomNeed, PrintCandidate } from "@/types/providerModule";

import { loadKayouRelations } from "./cardRelations";
import { kayouSetLabelFromLedger } from "./pipeline/ledgers";
import { stampKayouFoil } from "./finishes";
import {
  kayouLenticularCropProfileForPrintKey,
  kayouLenticularGridForPrintKey,
  kayouScanCropForPrintKey,
} from "./pipeline/lenticular";
import { stampKayouBack } from "./sources/backs";
import {
  NARUTO_KAYOU_EFFECT_PACK_ID,
  NARUTO_KAYOU_PACK_ID,
  NARUTO_KAYOU_PRINT_GAME,
  NARUTO_KAYOU_PROVIDER_ID,
} from "./pack";
import { suggestKayouFoilPlayroomSamples } from "./playroomSamples";
import {
  formatKayouReference,
  kayouSetSortKey,
  normalizeKayouSearchQuery,
} from "./printKey";
import { hubPack } from "./cataloguePack";
import { hubHooks } from "./catalogueHubHooks";

const built = createEmptyLocalTcgProvider({
  hub: hubPack,
  hubHooks,
  lineSpec: {
    providerId: NARUTO_KAYOU_PROVIDER_ID,
    providerLabel: "Naruto Kayou",
    catalogueLabel: "Naruto Kayou",
    catalogueAliases: ["Kayou", "KAYOU Naruto"],
    factLabel: "Naruto Kayou",
    packId: NARUTO_KAYOU_PACK_ID,
    effectPackId: NARUTO_KAYOU_EFFECT_PACK_ID,
    printGame: NARUTO_KAYOU_PRINT_GAME,
    cardRelations: { build: loadKayouRelations },
    defaultLanguage: "en",
    catalogLifecycle: "living",
    syncHint: "Catalogue Sync (admin)",
    websiteUrl: "https://www.narutocards.ca/",
    archiveSites: { never: ["kayouofficial.com"] },
    formatReference: formatKayouReference,
    setLabel: kayouSetLabelFromLedger,
    setSortKey: kayouSetSortKey,
    normalizeSearchQuery: normalizeKayouSearchQuery,
    notes:
      "Kayou Naruto (cartes à collectionner) → `data/naruto/kayou/`. Checklist + faces CDN narutocards.ca (`narutocards-kayou-checklist.json`). Versos par rareté via kayouofficial.com (`back.<tier>.webp`). Autre éditeur que Bandai Carddass et CICABOOM Mythos.",
  },
  runPipeline: async (argv) => {
    const { runNarutoKayouPackPipeline } = await import(
      /* webpackIgnore: true */
      "./extract"
    );
    return runNarutoKayouPackPipeline(argv);
  },
});

function stampKayouPrint(candidate: PrintCandidate): PrintCandidate {
  const grid = kayouLenticularGridForPrintKey(candidate.printKey);
  const scanCrop = kayouScanCropForPrintKey(candidate.printKey);
  const lenticularCropProfile = kayouLenticularCropProfileForPrintKey(
    candidate.printKey,
  );
  const stamped = stampKayouBack(stampKayouFoil(candidate));
  const withGrid = grid ? { ...stamped, lenticularGrid: grid } : stamped;
  const withCrop = scanCrop ? { ...withGrid, scanCrop } : withGrid;
  const withLenticularCrop = lenticularCropProfile
    ? { ...withCrop, lenticularCropProfile }
    : withCrop;
  const orient = artOrientationForPackPrint(
    NARUTO_KAYOU_PACK_ID,
    candidate.printKey,
    candidate.language ?? "en",
  );
  if (orient?.landscapeFace) {
    return { ...withLenticularCrop, landscapeFace: true };
  }
  return withLenticularCrop;
}

function stampList(cards: PrintCandidate[]): PrintCandidate[] {
  return cards.map(stampKayouPrint);
}

export const narutokayouModule = {
  ...built.module,
  info: {
    ...built.module.info,
    capabilities: [
      ...new Set([...(built.module.info.capabilities ?? []), "price" as const]),
    ],
    referencePriceSource: true,
    evidenceOnlyPriceRefresh: true,
    sourceAliases: ["narutocardgame.gg"],
    notes:
      `${built.module.info.notes ?? ""} Prix : côtes narutocardgame.gg (staging).`.trim(),
  },
  refreshBarcodePriceOffers: async (
    ...args: Parameters<
      NonNullable<typeof built.module.refreshBarcodePriceOffers>
    >
  ) => {
    const { refreshKayouGgPriceOffers } = await import("./sources/prices");
    return refreshKayouGgPriceOffers(...args);
  },
  searchPrints: async (
    ...args: Parameters<NonNullable<typeof built.module.searchPrints>>
  ) => stampList(await built.module.searchPrints!(...args)),
  lookupPrint: async (
    ...args: Parameters<NonNullable<typeof built.module.lookupPrint>>
  ) => {
    const card = await built.module.lookupPrint!(...args);
    return card ? stampKayouPrint(card) : null;
  },
  listSetPrints: built.module.listSetPrints
    ? async (
        ...args: Parameters<NonNullable<typeof built.module.listSetPrints>>
      ) => stampList(await built.module.listSetPrints!(...args))
    : undefined,
  suggestFoilPlayroomSamples: async (needs: readonly FoilPlayroomNeed[]) =>
    suggestKayouFoilPlayroomSamples(needs),
};
