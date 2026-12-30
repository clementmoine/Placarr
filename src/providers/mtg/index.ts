/**
 * Magic: The Gathering — catalogue local Scryfall.
 */
import { createEmptyLocalTcgProvider } from "@/providers/shared/cardCatalogue/createEmptyLocalTcgProvider";
import { fullsetSetLabel } from "@/providers/shared/fullset/setLabels";

import { decorateMtgCandidate } from "./finishes";
import {
  MTG_EFFECT_PACK_ID,
  MTG_PACK_ID,
  MTG_PRINT_GAME,
  MTG_PROVIDER_ID,
} from "./pack";
import { formatMtgReference } from "./printKey";
import {
  scryfallSetLabel,
  scryfallSetReleaseDate,
} from "./harvest/scryfallSetLabels";
import { isoDayNumber } from "@/lib/text/dates";
import {
  ccgtraderSetInfo,
  ccgtraderSetSortKey,
} from "@/providers/shared/ccgtrader/setIndex";
import { loadMtgRelations } from "./cardRelations";
import { hubPack } from "./cataloguePack";
import { hubHooks } from "./catalogueHubHooks";

const built = createEmptyLocalTcgProvider({
  hub: hubPack,
  hubHooks,
  lineSpec: {
    providerId: MTG_PROVIDER_ID,
    providerLabel: "Magic: The Gathering (Scryfall)",
    catalogueLabel: "Magic: The Gathering",
    factLabel: "Magic: The Gathering",
    packId: MTG_PACK_ID,
    effectPackId: MTG_EFFECT_PACK_ID,
    printGame: MTG_PRINT_GAME,
    defaultLanguage: "fr",
    catalogLifecycle: "living",
    syncHint: "Catalogue Sync (admin) — Scryfall all_cards",
    websiteUrl: "https://scryfall.com/",
    archiveSites: {
      last: ["tcgplayer.com", "cardmarket.com", "cardtrader.com"],
      later: [
        "scryfall.com",
        "scryfall.io",
        "daybreakgames.com",
        "wizards.com",
      ],
    },
    notes:
      "Magic: The Gathering → `data/mtg/`. Moisson Scryfall `all_cards` — titres/faces **en** (original) + **fr**, plus exclusives hors EN/FR. Fullset.fr libellés FR set (pack_documents). Finishes sur le candidat, pas dans la printKey. Catalogue-only.",
    formatReference: formatMtgReference,
    borrowFaceAcrossLocales: true,
    cardRelations: { build: loadMtgRelations },
    decorateCandidate: (base) => decorateMtgCandidate(base),
    setLabel: (code, language) =>
      fullsetSetLabel(MTG_PACK_ID, code, language) ??
      scryfallSetLabel(code) ??
      ccgtraderSetInfo(MTG_PACK_ID, code)?.name ??
      code.trim().toUpperCase(),
    // Ordre chronologique : date Scryfall, sinon CCG Trader.
    setSortKey: (code) =>
      isoDayNumber(scryfallSetReleaseDate(code)) ??
      ccgtraderSetSortKey(MTG_PACK_ID, code),
    listRemotePrintSets: async (language) => {
      const { listScryfallRemoteSets } = await import(
        /* webpackIgnore: true */
        "./harvest/listScryfallSets"
      );
      return listScryfallRemoteSets({ language });
    },
  },
  runPipeline: async (argv) => {
    const { withCardnexusPackFacesStep } = await import(
      /* webpackIgnore: true */
      "@/providers/commerce/cardnexus/fillPackFaces"
    );
    const { runMtgPackPipeline } = await import(
      /* webpackIgnore: true */
      "./extract"
    );
    return withCardnexusPackFacesStep(
      { packId: MTG_PACK_ID, printGame: MTG_PRINT_GAME },
      runMtgPackPipeline,
    )(argv);
  },
});

export const mtgModule = built.module;
