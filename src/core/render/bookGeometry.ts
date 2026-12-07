/**
 * Géométrie d'un livre en 3D (fiche et plein écran, ADR-033) : épaisseur,
 * plats, bloc de pages en retrait, mors et ouverture du plat avant.
 *
 * L'épaisseur vient de la tranche quand une source en donne le scan (son
 * rapport largeur / hauteur), sinon du nombre de pages. Les constantes sont
 * des ordres de grandeur de rendu, pas des mesures de l'exemplaire : aucune
 * n'est affichée comme un fait.
 */

/** Épaisseur relative (à la hauteur) sans tranche ni nombre de pages. */
export const BOOK_DEFAULT_DEPTH_RATIO = 0.06;
/**
 * Épaisseur relative ajoutée par page : un poche de ~18 cm de haut sur un
 * papier courant (~0,07 mm par page) — 190 pages ≈ 1,3 cm.
 */
const DEPTH_PER_PAGE = 0.0004;
/** Deux plats de couverture souple, en fraction de la hauteur. */
const COVERS_DEPTH = 0.006;
const MIN_DEPTH_RATIO = 0.02;
const MAX_DEPTH_RATIO = 0.3;

const clampDepth = (ratio: number) =>
  Math.min(MAX_DEPTH_RATIO, Math.max(MIN_DEPTH_RATIO, ratio));

export function bookDepthRatio(input: {
  pageCount?: number | null;
  /** Dimensions naturelles du scan de la tranche. */
  spine?: { width: number; height: number } | null;
}): number {
  const spine = input.spine;
  if (spine && spine.width > 0 && spine.height > 0) {
    return clampDepth(
      Math.min(spine.width, spine.height) / Math.max(spine.width, spine.height),
    );
  }
  const pages = input.pageCount ?? 0;
  if (!Number.isFinite(pages) || pages <= 0) return BOOK_DEFAULT_DEPTH_RATIO;
  return clampDepth(pages * DEPTH_PER_PAGE + COVERS_DEPTH);
}

/** Épaisseur d'un plat, en fraction de l'épaisseur du livre. */
const BOARD_OF_DEPTH = 0.08;
const BOARD_MIN_PX = 0.8;
const BOARD_MAX_PX = 3;
/** Débord des plats autour du bloc (chasse), en fraction de la hauteur. */
const SQUARE_OF_HEIGHT = 0.008;
/** Mors : sillon du plat avant, à cette fraction de la largeur depuis le dos. */
const HINGE_OF_WIDTH = 0.045;

export type BookParts = {
  /** Épaisseur d'un plat (px). */
  board: number;
  /** Distance du mors au dos, sur le plat avant (px). */
  hinge: number;
  /** Bloc de pages, centré en hauteur et en profondeur ; `left` depuis le centre. */
  pages: { left: number; width: number; height: number; depth: number };
};

/** Pièces du livre pour un encombrement donné (px, origine au centre). */
export function bookParts(size: {
  width: number;
  height: number;
  depth: number;
}): BookParts {
  const { width, height, depth } = size;
  const board = Math.min(
    BOARD_MAX_PX,
    Math.max(BOARD_MIN_PX, depth * BOARD_OF_DEPTH),
    depth / 4,
  );
  const square = Math.max(1, height * SQUARE_OF_HEIGHT);
  return {
    board,
    hinge: width * HINGE_OF_WIDTH,
    pages: {
      left: -width / 2,
      width: width - square,
      height: height - 2 * square,
      depth: Math.max(0, depth - 2 * board),
    },
  };
}

/** Le plat respire au repos : il s'entrouvre puis se referme. */
const BREATH_DEGREES = 9;
const BREATH_PERIOD_S = 7;
/**
 * Ouverture au survol : au-delà de l'angle droit, sinon le plat ouvert vers
 * le spectateur cache encore la page de garde.
 */
const HOVER_DEGREES = 110;

/**
 * Angle d'ouverture visé du plat avant (degrés, autour du dos) : nul à
 * l'arrêt, un souffle lent au repos (`amplitude` 0..1, comme le balancement),
 * franc au survol.
 */
export function bookCoverOpenAngle(input: {
  t: number;
  amplitude: number;
  hover: boolean;
}): number {
  if (input.hover) return HOVER_DEGREES;
  const phase = (1 - Math.cos((input.t * 2 * Math.PI) / BREATH_PERIOD_S)) / 2;
  return BREATH_DEGREES * phase * input.amplitude;
}

/**
 * Décalage du livre (fraction de sa largeur, vers le côté gouttière) pour que
 * le plat ouvert, qui déborde au-delà du dos, reste dans son cadre.
 */
export function bookOpenShift(angleDegrees: number): number {
  const outward = -Math.cos((angleDegrees * Math.PI) / 180);
  // Plat au-delà de l'angle droit : sa projection passe derrière le dos ; la
  // perspective l'élargit encore, d'où la marge.
  return Math.max(0, outward + Math.max(0, (angleDegrees - 60) / 120)) * 0.38;
}
