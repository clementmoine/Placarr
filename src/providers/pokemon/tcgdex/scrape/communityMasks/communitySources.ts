/** Dépôts, motifs et cartes écartées, lus dans `curated/community-foils.json`. */
import type {
  Ellipse,
  FrameDepth,
  PixelBox,
} from "@/providers/shared/cardFoilMask/foilMask";

import communityFoils from "../../curated/community-foils.json";

export const MASK_SOURCES = communityFoils.sources;

const PATTERNS = communityFoils.patterns as readonly {
  foil: string;
  sets: readonly string[];
  alsoPlain?: boolean;
}[];
const CUTOUT_WINDOWS = communityFoils.cutoutWindows.sets as unknown as Readonly<
  Record<string, PixelBox>
>;
export const STAGE_BADGE = communityFoils.cutoutWindows
  .badge as unknown as Ellipse;

const PREFER_CUTOUTS = new Set<string>(communityFoils.preferCutouts);
const REFUSED = new Set<string>(
  communityFoils.refused.flatMap(({ cards }) => cards),
);

export const foiledSets = () => PATTERNS.flatMap(({ sets }) => sets);

export const setOfCard = (cardId: string) =>
  cardId.slice(0, cardId.lastIndexOf("-"));

/** Motif TCG Live d'une série ; `null` si rien ne l'atteste. */
export function patternOfSet(setId: string): string | null {
  return PATTERNS.find(({ sets }) => sets.includes(setId))?.foil ?? null;
}

const CARD_PATTERNS = communityFoils.cardPatterns as readonly {
  foil: string;
  cards: readonly string[];
  zone?: "subject";
  frame?: boolean;
}[];
const cardPattern = (cardId: string) =>
  CARD_PATTERNS.find(({ cards }) => cards.includes(cardId));

/** Le Pokémon brille, pas le fond : les masques publiés sont à inverser. */
export const foilsSubject = (cardId: string) =>
  cardPattern(cardId)?.zone === "subject";
/** Pastille d'évolution, sous le Pokémon d'une carte à inverser. */
export const SUBJECT_BADGE = communityFoils.cutoutWindows
  .subjectBadge as unknown as Ellipse;

/** La carte existe aussi en version mate, dans un autre produit. */
export const existsPlain = (cardId: string): boolean =>
  PATTERNS.some(
    ({ sets, alsoPlain }) => alsoPlain && sets.includes(setOfCard(cardId)),
  );

/** Motif d'une carte : le sien s'il diffère, sinon celui de sa série. */
export function patternOfCard(cardId: string): string | null {
  return cardPattern(cardId)?.foil ?? patternOfSet(setOfCard(cardId));
}

const FRAMES = communityFoils.frames as unknown as {
  default: FrameDepth;
  sets: Readonly<Record<string, FrameDepth>>;
  withoutStrip: { sets: readonly string[]; depth: FrameDepth };
};

/**
 * Bord des langues qui n'ont pas la bande e-Reader anglaise ; `null` si le bord
 * anglais vaut pour toutes.
 */
export const frameWithoutStrip = (setId: string): FrameDepth | null =>
  FRAMES.withoutStrip.sets.includes(setId) ? FRAMES.withoutStrip.depth : null;

/** Bord brillant : celui des Pokémon-ex, et des cartes qui le déclarent. */
export function frameOfCard(cardId: string, name: string): FrameDepth | null {
  if (!/\sex$/.test(name) && !cardPattern(cardId)?.frame) return null;
  return FRAMES.sets[setOfCard(cardId)] ?? FRAMES.default;
}

/** Fenêtre d'une série que seules les images par carte couvrent. */
export const cutoutWindow = (setId: string): PixelBox | null =>
  CUTOUT_WINDOWS[setId] ?? null;
export const cutoutSets = () => Object.keys(CUTOUT_WINDOWS);

export const prefersCutout = (cardId: string) => PREFER_CUTOUTS.has(cardId);
export const isRefused = (cardId: string) => REFUSED.has(cardId);

/** Numéro au catalogue : TCGdex écrit `H01` là où les planches écrivent `H1`. */
export const catalogueNumber = (cardId: string): string =>
  cardId.slice(cardId.lastIndexOf("-") + 1).replace(/^H(\d)$/, "H0$1");
