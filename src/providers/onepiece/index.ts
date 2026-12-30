/**
 * One Piece Card Game — ligne catalogue locale (punk-records + faces Bandai).
 */
import { apkStoreClient } from "@/providers/shared/apkStoreClient";
import { createEmptyLocalTcgProvider } from "@/providers/shared/cardCatalogue/createEmptyLocalTcgProvider";

import { loadOnepieceRelations } from "./cardRelations";
import {
  ONEPIECE_EFFECT_PACK_ID,
  ONEPIECE_PACK_ID,
  ONEPIECE_PRINT_GAME,
  ONEPIECE_PROVIDER_ID,
} from "./pack";
import { decorateOnepieceDonFoil } from "./donFoils";
import { stampOnepieceBack } from "./onepieceBack";
import { formatOnepieceReference } from "./printIdentity";
import {
  onepiecePrintFacts,
  onepieceSealedDistributionCitation,
} from "./sources/digCitations";
import { hubPack } from "./cataloguePack";
import { hubHooks } from "./catalogueHubHooks";

const built = createEmptyLocalTcgProvider({
  hub: hubPack,
  hubHooks,
  lineSpec: {
    providerId: ONEPIECE_PROVIDER_ID,
    providerLabel: "One Piece Card Game",
    catalogueLabel: "One Piece Card Game",
    catalogueAliases: ["OPTCG", "One Piece"],
    factLabel: "One Piece Card Game",
    packId: ONEPIECE_PACK_ID,
    effectPackId: ONEPIECE_EFFECT_PACK_ID,
    printGame: ONEPIECE_PRINT_GAME,
    defaultLanguage: "fr",
    catalogLifecycle: "living",
    syncHint: "Catalogue Sync (admin)",
    websiteUrl: "https://en.onepiece-cardgame.com/cardlist/",
    archiveSites: { later: ["onepiece-cardgame.com", "bandai-tcg-plus.com"] },
    formatReference: formatOnepieceReference,
    probePrintKey: "onepiece:op17-001",
    borrowFaceAcrossLocales: true,
    decorateCandidate: (candidate) =>
      decorateOnepieceDonFoil(stampOnepieceBack(candidate)),
    listRemotePrintSets: async () => {
      const { listOnepieceRemoteSets } = await import(
        /* webpackIgnore: true */
        "./punkRecords"
      );
      return listOnepieceRemoteSets();
    },
    notes:
      "Bandai OPTCG → `data/onepiece/`. Titres FR/EN via punk-records (vegapull) ; DON!! via don-cardlist.pdf (`art.don-cardlist.webp`) ; faces cardlist Bandai (`art.bandai.webp`) ; scellé opecards.fr. Pas de client Unity foil Bandai : face plate, sauf les DON!! foil et dorées des coffrets PRB, au masque mesuré.",
    cardRelations: { build: loadOnepieceRelations },
    printFacts: onepiecePrintFacts,
    sealedCitation: onepieceSealedDistributionCitation,
  },
  runPipeline: async (argv) => {
    const { withCardnexusPackFacesStep } = await import(
      /* webpackIgnore: true */
      "@/providers/commerce/cardnexus/fillPackFaces"
    );
    const { runOnepiecePackPipeline } = await import(
      /* webpackIgnore: true */
      "./extract"
    );
    return withCardnexusPackFacesStep(
      { packId: ONEPIECE_PACK_ID, printGame: ONEPIECE_PRINT_GAME },
      runOnepiecePackPipeline,
    )(argv);
  },
});

/** La Sync pose d'abord ONE PIECE Teaching, d'où viennent des faces (ADR-026). */
export const onepieceModule = built.line.attachCatalog({
  ...built.catalog,
  ensureClient: apkStoreClient(ONEPIECE_PACK_ID),
});
