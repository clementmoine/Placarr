/**
 * Optique d'une carte lenticulaire, commune aux rendus CSS et WebGL.
 *
 * Une feuille de fines lentilles cylindriques couvre des images entrelacées :
 * selon l'angle, chaque lentille n'en montre qu'une. Trois choses rendent le
 * passage doux sur une vraie carte :
 * - la tache vue sous une lentille a une largeur, donc deux images voisines se
 *   mélangent un instant (le dédoublement) ;
 * - l'œil est proche : l'angle change d'un bord à l'autre de la carte, et le
 *   passage la traverse au lieu de tomber partout à la fois ;
 * - les lentilles sont si fines qu'on ne les distingue que de près.
 *
 * Les longueurs sont en millimètres de carte, jamais en pixels d'écran : la
 * trame garde sa taille réelle, de la tuile au plein écran.
 */

export type LenticularAxis = "x" | "y";

/** 75 lentilles par pouce, la trame courante des cartes tenues en main. */
export const LENS_PITCH_MM = 25.4 / 75;

/** Grand côté d'une carte. */
export const CARD_LONG_SIDE_MM = 88;

/**
 * Passage d'une image à la suivante, en fractions de l'écart entre deux images.
 * Leur somme reste sous 1 : quand la vue est sur une image, toute la carte la
 * montre, nette.
 */
export const TRANSITION = {
  /** Largeur du mélange en un point de la carte. */
  blend: 0.46,
  /** Retard d'un bord de la carte sur l'autre. */
  sweep: 0.34,
  /** Retard d'un bord d'une lentille sur l'autre. */
  lens: 0.12,
} as const;

const clamp01 = (value: number): number =>
  value < 0 ? 0 : value > 1 ? 1 : value;

/** Départ et arrivée sans à-coup (dérivées première et seconde nulles). */
export function smootherstep(value: number): number {
  const t = clamp01(value);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/**
 * Part de l'image suivante en un point de la carte.
 *
 * `fraction` : position de la vue entre deux images (0 : la première, 1 : la
 * seconde) ; `across` : place du point sur la carte, de 0 à 1.
 */
export function nextFaceWeight(fraction: number, across: number): number {
  const local = fraction + TRANSITION.sweep * (across - 0.5);
  return smootherstep((local - 0.5) / TRANSITION.blend + 0.5);
}

/** Points du dégradé CSS : assez pour que la courbe ne montre aucun angle. */
const MASK_STOPS = 12;

/**
 * Masque CSS de l'image suivante. `hidden` ou `opaque` quand toute la carte
 * montre une seule image : rien à mélanger, donc rien à redessiner.
 */
export function nextFaceMask(
  axis: LenticularAxis,
  fraction: number,
): "hidden" | "opaque" | string {
  const weights = Array.from({ length: MASK_STOPS + 1 }, (_, i) =>
    nextFaceWeight(fraction, i / MASK_STOPS),
  );
  if (weights.every((weight) => weight < 0.002)) return "hidden";
  if (weights.every((weight) => weight > 0.998)) return "opaque";
  const stops = weights.map(
    (weight, i) =>
      `rgba(0,0,0,${weight.toFixed(3)}) ${((i / MASK_STOPS) * 100).toFixed(2)}%`,
  );
  return `linear-gradient(${axis === "x" ? "to right" : "to bottom"}, ${stops.join(", ")})`;
}

/** Sous ce pas, en pixels réels, une trame bat avec l'écran (moiré). */
const MIN_LENS_PX = 3;
/** À partir de ce pas, le relief est montré en entier. */
const FULL_LENS_PX = 7;

/**
 * Pas des lentilles en pixels réels, et part visible de leur relief.
 *
 * Un nombre entier de pixels : toutes les lentilles se dessinent pareil, donc
 * ni moiré ni crénelage. Plus fines que l'écran, elles ne se voient pas, comme
 * sur une vraie carte tenue à bout de bras : `detail` vaut 0.
 */
export function lensGrid(
  widthPx: number,
  heightPx: number,
): { pitchPx: number; detail: number } {
  const pxPerMm = Math.max(widthPx, heightPx) / CARD_LONG_SIDE_MM;
  const pitch = LENS_PITCH_MM * pxPerMm;
  if (!(pitch >= MIN_LENS_PX)) return { pitchPx: 0, detail: 0 };
  const seen = clamp01(
    (pitch - MIN_LENS_PX + 1) / (FULL_LENS_PX - MIN_LENS_PX),
  );
  return { pitchPx: Math.round(pitch), detail: seen };
}
