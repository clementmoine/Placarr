/**
 * Ligne TCG locale vide-mais-branchée — factory pour les catalogues qui
 * ouvrent un onglet avant la première moisson (phase 7 : OPTCG, YGO, MTG).
 */
import { cardCatalogueHooks } from "@/providers/shared/cardCatalogue/pipeline";
import {
  createLocalTcgLine,
  type LocalTcgLine,
  type LocalTcgLineSpec,
} from "@/providers/shared/cardCatalogue/localTcgLine";
import type { CataloguePackInfo } from "@/types/cataloguePack";
import type { CataloguePackServerHooks } from "@/types/cataloguePackHooks";
import type {
  ProviderCatalogHooks,
  ProviderModule,
} from "@/types/providerModule";

export type EmptyLocalTcgProvider = {
  line: LocalTcgLine;
  catalog: ProviderCatalogHooks;
  module: ProviderModule;
};

export function createEmptyLocalTcgProvider(input: {
  lineSpec: LocalTcgLineSpec;
  /** Pack annoncé au hub Catalogue (`catalog.hubPacks`, ADR-050). */
  hub?: CataloguePackInfo;
  /** Crochets serveur du pack pour l'admin Catalogue (`catalog.hubHooks`). */
  hubHooks?: CataloguePackServerHooks;
  runPipeline: (
    argv: readonly string[],
  ) => Promise<{ cards: number; products: number }>;
  /** Same meaning as `cardCatalogueHooks` (e.g. Naruto checklist on auto). */
  autoSkip?: readonly string[];
}): EmptyLocalTcgProvider {
  const line = createLocalTcgLine(input.lineSpec);
  const catalog = cardCatalogueHooks({
    packId: input.lineSpec.packId,
    hub: input.hub,
    hubHooks: input.hubHooks,
    effectPackId: input.lineSpec.effectPackId,
    printGame: input.lineSpec.printGame,
    dbPath: line.index.dbPath,
    runPipeline: input.runPipeline,
    autoSkip: input.autoSkip,
  });
  return {
    line,
    catalog,
    module: line.attachCatalog(catalog),
  };
}
