/**
 * Où une carte brille : calcul pur, sans fichier ni jeu. Chaque pack déclare
 * ses mises en page ; les coordonnées sont données dans `MASK_FRAME`, quelle
 * que soit la taille du scan.
 */

/** Gauche, haut, droite, bas. */
export type PixelBox = readonly [number, number, number, number];
/** Centre x, centre y, rayon x, rayon y. */
export type Ellipse = readonly [number, number, number, number];
/** Épaisseur à gauche, en haut, à droite, en bas. */
export type FrameDepth = readonly [number, number, number, number];

/** Cadre commun des masques, au format d'une carte. */
export const MASK_FRAME = { width: 600, height: 825 } as const;

/** Ce qui brille sur une carte, et ce qui y reste mat. */
export type MaskLayout = {
  /** Le décor derrière le sujet par défaut, le sujet, ou tout le reste. */
  zone?: "subject" | "body";
  /** Illustration, seule partie montrée au modèle. */
  window: PixelBox;
  /** Ce qu'elle montre, quand ce n'est pas un personnage. */
  depicts?: "object";
  /** Bord : brillant, sauf en zone `body` où c'est lui qui reste mat. */
  frame?: FrameDepth;
  /** Imprimé par-dessus l'illustration : étiquettes, pastilles, portraits. */
  matte?: { boxes?: readonly PixelBox[]; ellipses?: readonly Ellipse[] };
};

const inBox = ([left, top, right, bottom]: PixelBox, x: number, y: number) =>
  x >= left && x < right && y >= top && y < bottom;
const inEllipse = ([cx, cy, rx, ry]: Ellipse, x: number, y: number) =>
  ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1;

/** Le foil suit parfois la mise en page seule : rien à détourer. */
export const needsSubject = ({ zone }: MaskLayout): boolean => zone !== "body";

function drawn(value: (x: number, y: number) => number): Uint8Array {
  const { width, height } = MASK_FRAME;
  return Uint8Array.from({ length: width * height }, (_, i) =>
    value(i % width, Math.floor(i / width)),
  );
}

/**
 * Masque d'une carte, 255 sur le foil. `subject` couvre `window` seule, 255 sur
 * le sujet détouré ; la zone `body` s'en passe. `printed` couvre la carte, 255
 * sur ce qui est imprimé par-dessus l'illustration et reste mat.
 */
export function foilMask(
  { zone, window, frame, matte }: MaskLayout,
  subject: ArrayLike<number> = [],
  printed: ArrayLike<number> | null = null,
): Uint8Array {
  const { width, height } = MASK_FRAME;
  const [fl, ft, fr, fb] = frame ?? [0, 0, 0, 0];
  const inside: PixelBox = [fl, ft, width - fr, height - fb];
  if (zone === "body") {
    return drawn((x, y) =>
      inBox(inside, x, y) && !inBox(window, x, y) ? 255 : 0,
    );
  }
  const [left, top, right] = window;
  return drawn((x, y) => {
    const onCard = inBox(inside, x, y);
    if (!inBox(window, x, y)) return onCard ? 0 : 255;
    if (
      onCard &&
      (printed?.[y * width + x] ||
        matte?.boxes?.some((box) => inBox(box, x, y)) ||
        matte?.ellipses?.some((ellipse) => inEllipse(ellipse, x, y)))
    ) {
      return 0;
    }
    const lit = subject[(y - top) * (right - left) + x - left]!;
    return zone === "subject" ? lit : 255 - lit;
  });
}

/** Part de l'illustration qu'un sujet occupe, au moins et au plus. */
const SUBJECT_SHARE = [0.08, 0.8] as const;
/** Part de pixels où le modèle hésite, au plus. */
const MAX_DOUBT = 0.06;
/**
 * Part d'un bord gauche ou droit couverte par le sujet, au plus. Au-delà, le
 * modèle a presque toujours pris le décor avec lui : 17 masques officiels sur
 * 471 seulement couvrent tout un côté (Pokémon, mesuré le 2026-12-27).
 */
const MAX_SIDE = 0.93;
/** Règles du contrôle : un masque gardé sous d'autres règles est à refaire. */
export const SUBJECT_CHECK = [...SUBJECT_SHARE, MAX_DOUBT, MAX_SIDE] as const;
/** Le modèle s'arrête parfois un pixel ou deux avant le bord. */
const SIDE_INSET = 4;

function sideShare(subject: ArrayLike<number>, width: number, x: number) {
  const height = subject.length / width;
  let lit = 0;
  for (let y = 0; y < height; y += 1) {
    if (subject[y * width + x]! >= 128) lit += 1;
  }
  return lit / height;
}

/**
 * Un détourage vide, qui prend tout, qui hésite ou qui couvre tout un côté ne
 * donne pas de foil. `width` : largeur de l'illustration détourée.
 */
export function isClearSubject(
  subject: ArrayLike<number>,
  width: number,
): boolean {
  let lit = 0;
  let doubt = 0;
  for (let i = 0; i < subject.length; i += 1) {
    if (subject[i]! >= 128) lit += 1;
    if (subject[i]! > 50 && subject[i]! < 205) doubt += 1;
  }
  const share = lit / subject.length;
  return (
    share >= SUBJECT_SHARE[0] &&
    share <= SUBJECT_SHARE[1] &&
    doubt / subject.length <= MAX_DOUBT &&
    sideShare(subject, width, SIDE_INSET) <= MAX_SIDE &&
    sideShare(subject, width, width - 1 - SIDE_INSET) <= MAX_SIDE
  );
}

/** Niveau à partir duquel un masque officiel, souvent gris, fait briller. */
const LIT_LEVEL = 60;

/**
 * Part de l'illustration où deux masques du cadre commun disent la même chose,
 * de 0 à 1. Hors de `window`, la mise en page suffit : rien à y juger.
 */
export function maskAgreement(
  mask: ArrayLike<number>,
  official: ArrayLike<number>,
  [left, top, right, bottom]: PixelBox,
): number {
  let same = 0;
  for (let y = top; y < bottom; y += 1) {
    for (let x = left; x < right; x += 1) {
      const i = y * MASK_FRAME.width + x;
      if (mask[i]! >= 128 === official[i]! >= LIT_LEVEL) same += 1;
    }
  }
  return same / ((right - left) * (bottom - top));
}
