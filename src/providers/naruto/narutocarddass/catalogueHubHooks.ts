/**
 * Crochets serveur que ce pack déclare à l'admin Catalogue (ADR-050),
 * branchés sur le module par `catalog.hubHooks`.
 */
import type { CataloguePackServerHooks } from "@/types/cataloguePackHooks";

import {
  buildCarddassCatalogueBrowseRows,
  clearCarddassCatalogueBrowseCache,
  listCarddassCatalogueBrowsePage,
} from "./catalogueBrowse";
import {
  collapseNarutoCatalogueIdentityRows,
  resolveCarddassPrintScopedFace,
} from "./catalogueMaterialize";
import { narutoCollectorNumberKey } from "./identity";
import { foldNarutoCardsIndex } from "./pipeline";
import { matchesNarutoPreferredLocaleAxis } from "./preferredLocaleAxis";

export const hubHooks: CataloguePackServerHooks = {
  // Pas de garde d'existence ici : sans sqlite, la fonction rend un
  // catalogue vide, pas « pas de corpus ».
  identityRows: () => buildCarddassCatalogueBrowseRows(),
  clearBrowseCache: clearCarddassCatalogueBrowseCache,
  browsePage: (input) =>
    listCarddassCatalogueBrowsePage({
      langs: input.langs,
      q: input.q,
      offset: input.offset,
      limit: input.limit,
      missingArtOnly: input.missingArtOnly,
      missingNameOnly: input.missingNameOnly,
      incompleteOnly: input.incompleteOnly,
      foilOnly: input.foilOnly,
      printed: input.printed ?? "all",
      preferLang: input.preferLang,
      localeMode: input.localeMode,
    }),
  collectorKey: narutoCollectorNumberKey,
  foldCardsIndex: foldNarutoCardsIndex,
  resolvePrintScopedFace: resolveCarddassPrintScopedFace,
  collapseCatalogueIdentityRows: collapseNarutoCatalogueIdentityRows,
  matchesPreferredLocaleAxis: matchesNarutoPreferredLocaleAxis,
};
