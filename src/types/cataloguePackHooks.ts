/**
 * Crochets serveur qu'un provider attache à son pack du hub Catalogue
 * (`ProviderCatalogHooks.hubHooks`, ADR-050) : ce que l'admin doit demander
 * au pack plutôt que deviner. Le pendant « code » de `CataloguePackInfo`, qui
 * reste des données seules lisibles côté client.
 */
import type { CardsIndexV1 } from "@/effects/cardsIndex";
import type { CatalogueCardRow } from "@/lib/admin/catalogueCards";

export type CatalogueFaceBrowsePageInput = {
  langs: readonly string[];
  q?: string;
  offset: number;
  limit: number;
  missingArtOnly?: boolean;
  missingNameOnly?: boolean;
  incompleteOnly?: boolean;
  foilOnly?: boolean;
  printed?: "all" | "printed" | "unprinted";
  preferLang?: string | null;
  localeMode?: "preferred" | "all";
  identityOnly?: boolean;
};

export type CatalogueFaceBrowsePage = {
  rows: CatalogueCardRow[];
  total: number;
};

export type PackStorySource = {
  claim: string;
  url: string;
};

export type PackStoryRow = {
  packId: string;
  id: string;
  /** Editorial live vs dig claim waiting for prose. */
  status: "editorial" | "draft";
  bodyFr: string;
  plainText: string;
  targets: {
    sealed: readonly string[];
    prints: readonly string[];
  };
  sources: readonly PackStorySource[];
};

export type CataloguePackServerHooks = {
  /**
   * Page de navigation servie par l'index du pack (SQL). Absent : le moteur
   * commun matérialise depuis l'index partagé.
   */
  browsePage?: (input: CatalogueFaceBrowsePageInput) => CatalogueFaceBrowsePage;
  /**
   * Toutes les lignes d'identité du pack, lues dans son propre index.
   * `null` : le pack n'a pas encore de corpus local. Absent : le moteur lit
   * l'index partagé (`LocalPrintsIndex`).
   */
  identityRows?: () => CatalogueCardRow[] | null;
  /** Vide le cache que `identityRows` / `browsePage` tiennent en mémoire. */
  clearBrowseCache?: () => void;
  /**
   * Complète une ligne après un parcours « identité seule » (l'art n'y est
   * pas résolu). Absent : la ligne est déjà complète.
   */
  hydrateBrowseRow?: (row: CatalogueCardRow) => CatalogueCardRow;
  foldCardsIndex?: (index: CardsIndexV1) => CardsIndexV1;
  resolvePrintScopedFace?: (opts: { printKey: string; lang: string }) => {
    artUrl: string;
    thumbUrl?: string;
    artFallbackFrom?: string;
  } | null;
  /**
   * Clé sous laquelle les sources de prix connaissent ce tirage, quand le
   * catalogue du pack l'identifie autrement. Rend la clé inchangée sinon.
   */
  priceLookupKey?: (printKey: string) => string;
  /**
   * Récits éditoriaux du pack (et brouillons en attente de rédaction), pour
   * l'onglet Récits de l'admin. `searchText` : texte de recherche propre à un
   * récit, en plus de ses champs affichés.
   */
  listStories?: () => Array<{ row: PackStoryRow; searchText?: string }>;
  /**
   * Clé normalisée d'une référence de collection, pour rapprocher une
   * recherche de la carte qu'elle désigne. `null` : pas une référence.
   */
  collectorKey?: (reference: string) => string | null;
  collapseCatalogueIdentityRows?: (
    rows: CatalogueCardRow[],
  ) => CatalogueCardRow[];
  matchesPreferredLocaleAxis?: (
    row: {
      kind?: string;
      printKey: string;
      set: string;
      card: string;
      appearanceSets?: readonly string[];
    },
    preferLang: string,
  ) => boolean;
};
