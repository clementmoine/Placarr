/**
 * Contrat des liens entre cartes (ADR-060).
 *
 * Un provider déclare trois choses, et rien d'autre :
 *
 * - des **groupes** de tirages qui ont quelque chose en commun : la même carte,
 *   le même personnage, la même couleur, le même trait ;
 * - des **liens** d'un groupe vers un autre (« cite », « évolue de »…) ;
 * - des **decks** publiés, qui listent des cartes.
 *
 * Il nomme lui-même ses facettes et ses sortes de liens : un jeu qui a des
 * encres, des attributs ou des archétypes n'a rien à demander au core.
 */

/** Texte par langue (`{ fr, en }`), codes courts en minuscules. */
export type LocalizedText = Readonly<Record<string, string>>;

/** Voir {@link RelationProof}. */
export type RelationBasis = "source" | "deduced";

/**
 * D'où vient un fait. `source` : la source l'écrit (identifiant de réédition,
 * champ « personnage », nom imprimé dans le texte de la carte). `deduced` :
 * nous l'avons rapproché (nom identique), la source ne le dit pas.
 */
export type RelationProof = {
  provider: string;
  basis: RelationBasis;
  /** Date ISO du relevé. */
  observedAt: string;
  /** Entre 0 et 1. */
  confidence: number;
  /** Page ou document à ouvrir pour vérifier — jamais une page d'accueil. */
  url: string;
};

/** Sortes de groupe que le core connaît ; toute autre sorte est une facette. */
export const CARD_GROUP = "card";
export const CHARACTER_GROUP = "character";

export type RelationRef = { kind: string; key: string };

/**
 * Des tirages qui partagent quelque chose.
 *
 * Deux déclarations peuvent porter le même `kind` + `key` : c'est ainsi qu'un
 * tirage rapproché par son nom rejoint une carte attestée sans emprunter sa
 * preuve. Un lien entre deux tirages vaut la plus faible des deux
 * appartenances.
 */
export type RelationGroup = RelationRef & {
  label: LocalizedText;
  /**
   * `printKey` des tirages. Quand la même clé nomme une autre carte dans une
   * langue à numérotation propre (ADR-062), celle-ci s'écrit
   * `numberedPrintRef(printKey, langue)`.
   */
  prints: readonly string[];
  proof: RelationProof;
};

export type RelationLink = {
  from: RelationRef;
  to: RelationRef;
  /** Une des sortes déclarées dans {@link CardRelations.linkKinds}. */
  kind: string;
  proof: RelationProof;
};

export type RelationDeck = {
  key: string;
  name: LocalizedText;
  /** Page publique du deck. */
  url: string;
  /** Format de jeu ou sorte de deck, avec le mot de la source. */
  format?: LocalizedText | null;
  publishedAt?: string | null;
  /** `card` = clé d'un groupe {@link CARD_GROUP}. */
  cards: readonly {
    card: string;
    /** `null` : la source liste la carte sans dire combien. */
    quantity: number | null;
  }[];
  proof: RelationProof;
};

export type CardRelations = {
  groups: readonly RelationGroup[];
  /** Facettes du jeu, dans l'ordre d'affichage, avec le mot du jeu. */
  facets?: readonly { kind: string; label: LocalizedText }[];
  /** Sortes de liens : lues de la carte qui cite, puis de la carte citée. */
  linkKinds?: readonly {
    kind: string;
    label: LocalizedText;
    /** Absent : le lien n'a pas de sens (« Liée à »). */
    reverseLabel?: LocalizedText;
  }[];
  links?: readonly RelationLink[];
  decks?: readonly RelationDeck[];
};

/**
 * Crochet posé sur le module qui possède le corpus. Appelé par la Sync commune
 * après `catalog.refresh` : il lit ce que la Sync vient d'écrire, sans moisson
 * à lui. `null` = rien à dire (source pas encore relevée) ; l'index déjà
 * construit reste en place.
 */
export type ProviderCardRelations = {
  build: (ctx: {
    signal?: AbortSignal;
  }) => CardRelations | null | Promise<CardRelations | null>;
};

/* ── Réponse de `GET /api/prints/relations` ─────────────────────────────── */

export type RelatedPrintDto = {
  printKey: string;
  /** Langue du tirage quand sa clé nomme une autre carte ailleurs, sinon `null`. */
  language: string | null;
  title: string;
  reference: string;
  setLabel: string | null;
  imageUrl: string | null;
  /** Exemplaire possédé de cette carte, s'il y en a un. */
  owned: { path: string } | null;
  /** Exemplaires demandés, dans une rangée de deck. */
  quantity: number | null;
  proof: RelationProof;
};

export type RelationRowDto = {
  id: string;
  kind: "variants" | "reprints" | "character" | "link" | "facets" | "deck";
  /** Personnage ou carte visés, quand la rangée en a un. */
  label: LocalizedText | null;
  /** Mot du lien (« Cite », « Citée par »), donné par le provider. */
  linkLabel: LocalizedText | null;
  total: number;
  ownedTotal: number;
  prints: RelatedPrintDto[];
};

export type RelationFacetDto = RelationRef & {
  kindLabel: LocalizedText;
  label: LocalizedText;
};

export type RelationDeckDto = Pick<RelationDeck, "key" | "name" | "url"> & {
  format: LocalizedText | null;
  publishedAt: string | null;
  quantity: number | null;
  proof: RelationProof;
};

export type PrintRelationsDto = {
  rows: RelationRowDto[];
  facets: RelationFacetDto[];
  /** Les plus récents, dans la limite demandée. */
  decks: RelationDeckDto[];
  decksTotal: number;
};
