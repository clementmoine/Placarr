/**
 * Crochets serveur qu'un provider attache à son pack du hub Catalogue
 * (`ProviderCatalogHooks.hubHooks`, ADR-050) : ce que l'admin doit demander
 * au pack plutôt que deviner. Le pendant « code » de `CataloguePackInfo`, qui
 * reste des données seules lisibles côté client.
 */
import type { CardsIndexV1 } from "@/effects/cardsIndex";
import type {
  CatalogueCardRow,
  CatalogueFaceFile,
} from "@/lib/admin/catalogueCards";
import type { MaskLayout } from "@/providers/shared/cardFoilMask/foilMask";
import type { CatalogueExtractScope } from "@/types/cataloguePack";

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

export type CataloguePackExtractContext = {
  /** Racine du dépôt (parent de `data/`). */
  repoRoot: string;
  signal?: AbortSignal;
};

export type CataloguePackExtractPlanInput = {
  scope: CatalogueExtractScope;
  /** `--skip …` des étapes déjà faites, quand l'extraction reprend. */
  skipArgs: readonly string[];
  /** Ligne d'annonce de la reprise, vide sinon. */
  resumePrelude: readonly string[];
  /** Auto Sync : pas de nouveau client, le dump Unity peut être sauté. */
  skipUnity?: boolean;
};

export type CataloguePackExtractPlan = {
  argv: string[];
  prelude: string[];
};

export type FoilGapItem = {
  id: string;
  section: string;
  detail: string;
  /** Needs APK / research — see docs/foil_apk_sources.md */
  apkGated?: boolean;
};

export type PackFoilGapAudit = {
  /** Change quand une entrée de l'audit change sur disque (mémo du rapport). */
  stamp: () => string;
  run: () => {
    items: FoilGapItem[];
    /** Mesures du pack, rendues telles quelles dans le rapport. */
    details?: Record<string, unknown>;
  };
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

/** Mise en page de foil d'une partie du pack, telle que la Sync s'en sert. */
export type PackMaskLayout = {
  label: string;
  layout: MaskLayout;
  /** Nombre de cartes où elle est mesurée ; absent : le pack la déclare. */
  cards?: number;
};

export type CataloguePackServerHooks = {
  /** Mises en page qui conviennent à ce tirage, la plus précise en premier. */
  maskLayouts?: (printKey: string) => PackMaskLayout[];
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
  /**
   * Faces « en plus » que le pack contribue à une carte (illustrations du jeu,
   * etc.) : non possédées (elles portent `borrowedFrom`), montrées pour
   * contexte, jamais la face, ne comblent pas une carte sans image. Vide ou
   * absent : le pack n'en ajoute pas.
   */
  supplementalFaces?: (row: {
    printKey: string;
    set: string;
    card: string;
    lang: string;
  }) => CatalogueFaceFile[];
  /**
   * Tirage dont cette face montre en fait la carte, quand la source a servi le
   * scan d'une réédition. `null` : la face est bien celle du tirage.
   */
  faceDonor?: (face: {
    printKey: string;
    sourceUrl: string | null;
  }) => string | null;
  resolvePrintScopedFace?: (opts: { printKey: string; lang: string }) => {
    artUrl: string;
    thumbUrl?: string;
    artFallbackFrom?: string;
  } | null;
  /**
   * Lance l'extraction du pack dans le processus courant (job Extract de
   * l'admin). Sans ce crochet, le pack n'a pas d'extraction.
   */
  runExtract?: (
    argv: string[],
    ctx: CataloguePackExtractContext,
  ) => Promise<void>;
  /**
   * Arguments et lignes d'annonce de l'extraction quand le pack ne se
   * contente pas des étapes à reprendre (choix de fournisseurs, d'APK, de
   * langues…). Absent : `skipArgs` et le `prelude` du descripteur.
   */
  extractPlan?: (
    input: CataloguePackExtractPlanInput,
  ) => CataloguePackExtractPlan | Promise<CataloguePackExtractPlan>;
  /** Après une extraction réussie (caches que le pack tient en mémoire). */
  afterExtract?: () => void | Promise<void>;
  /**
   * Audit des écarts de rendu foil du pack, pour le statut foil de l'admin.
   * Seuls les packs qui ont un rendu foil le déclarent.
   */
  foilGapAudit?: PackFoilGapAudit;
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
