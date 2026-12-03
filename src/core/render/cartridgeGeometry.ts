/**
 * Géométrie d'une cartouche, partagée par tous ses rendus : le modèle 3D de la
 * fiche, son repli CSS et la tuile 2D de l'étagère. Forme de la coque par
 * plateforme, fenêtre de l'étiquette sur la face, contour de l'autocollant
 * (coin bas-gauche coupé) et cadrage d'une image dans cette fenêtre.
 *
 * Une étiquette seule (`label`) remplit l'autocollant bord à bord ; la photo
 * d'une cartouche entière (`photo`) est recadrée sur l'étiquette lue dans ses
 * pixels (`detectCartridgeLabelCrop`), sinon sur un cadre type.
 */
import {
  detectCartridgeLabelCrop,
  type LabelCrop,
} from "@/core/render/cartridgeLabelCrop";
import { readImagePixels } from "@/lib/client/imagePixels";

export type CartridgeShape = {
  /** Rapport largeur / hauteur de la face (`aspect-ratio` CSS). */
  aspect: string;
  /** Épaisseur de la coque (repli CSS 3D). */
  depth: string;
  radius: string;
  backRadius: string;
  /** Carte de jeu (DS, 3DS, Switch) plutôt que cartouche à connecteur apparent. */
  isCard: boolean;
  /** Fenêtre de l'étiquette sur la face, en fractions de la face. */
  labelWindow: LabelCrop;
};

type ShapeSpec = Pick<CartridgeShape, "aspect" | "depth"> &
  Partial<Omit<CartridgeShape, "aspect" | "depth">>;

/** Étiquette d'une cartouche sans modèle : le haut de la face. */
const CARTRIDGE_LABEL: LabelCrop = {
  left: 0.12,
  top: 0.1,
  width: 0.76,
  height: 0.62,
};

/**
 * Proportions de la face et fenêtre de l'étiquette mesurées sur le modèle 3D
 * de la plateforme (`cartridgeModels`), pour que la tuile de l'étagère et la
 * vue 3D aient la même géométrie (ADR-033). `cartridgeModels.test.ts` vérifie
 * qu'elles suivent les modèles.
 */
const SHAPES: Record<string, ShapeSpec> = {
  ds: {
    aspect: "0.996",
    depth: "7px",
    radius: "4% 4% 4% 11%",
    backRadius: "4% 4% 11% 4%",
    isCard: true,
    labelWindow: { left: 0.091, top: 0.051, width: 0.823, height: 0.828 },
  },
  "3ds": {
    aspect: "0.964",
    depth: "7px",
    isCard: true,
    labelWindow: { left: 0.068, top: 0.086, width: 0.811, height: 0.836 },
  },
  switch: {
    aspect: "0.691",
    depth: "6px",
    isCard: true,
    labelWindow: { left: 0.088, top: 0.144, width: 0.816, height: 0.756 },
  },
  switch2: {
    aspect: "0.691",
    depth: "6px",
    isCard: true,
    labelWindow: { left: 0.088, top: 0.144, width: 0.816, height: 0.756 },
  },
  gb: {
    aspect: "0.885",
    depth: "14px",
    labelWindow: { left: 0.117, top: 0.285, width: 0.757, height: 0.59 },
  },
  gbc: {
    aspect: "0.877",
    depth: "14px",
    labelWindow: { left: 0.118, top: 0.329, width: 0.765, height: 0.588 },
  },
  gba: {
    aspect: "1.746",
    depth: "13px",
    labelWindow: { left: 0.138, top: 0.234, width: 0.726, height: 0.656 },
  },
  nes: {
    aspect: "0.894",
    depth: "24px",
    labelWindow: { left: 0.117, top: 0.277, width: 0.521, height: 0.722 },
  },
  snes: {
    aspect: "1.665",
    depth: "20px",
    labelWindow: { left: 0.132, top: 0.018, width: 0.758, height: 0.507 },
  },
  n64: {
    aspect: "1.539",
    depth: "19px",
    labelWindow: { left: 0.262, top: 0.091, width: 0.474, height: 0.842 },
  },
  megadrive: {
    aspect: "1.553",
    depth: "15px",
    labelWindow: { left: 0.099, top: 0.109, width: 0.802, height: 0.891 },
  },
  mastersystem: {
    aspect: "1.59",
    depth: "16px",
    labelWindow: { left: 0.023, top: 0.006, width: 0.955, height: 0.213 },
  },
  psp: {
    aspect: "0.987",
    depth: "8px",
    labelWindow: { left: 0.06, top: 0.021, width: 0.904, height: 0.918 },
  },
  gamegear: {
    aspect: "0.971",
    depth: "14px",
    labelWindow: { left: 0.087, top: 0.2, width: 0.827, height: 0.578 },
  },
};

const GENERIC: ShapeSpec = { aspect: "5 / 4", depth: "14px" };

export function cartridgeShape(platformKey?: string | null): CartridgeShape {
  const spec = SHAPES[platformKey ?? ""] ?? GENERIC;
  const isCard = spec.isCard ?? false;
  const radius = spec.radius ?? "6%";
  return {
    aspect: spec.aspect,
    depth: spec.depth,
    radius,
    backRadius: spec.backRadius ?? radius,
    isCard,
    labelWindow: spec.labelWindow ?? CARTRIDGE_LABEL,
  };
}

/** Coin arrondi de l'autocollant et coin bas-gauche coupé (fractions). */
const CORNER = 0.034;
const NOTCH_X = 0.075;
const NOTCH_Y = 0.93;

/** Contour de l'autocollant dans un carré unité (canvas, forme three). */
export function traceCartridgeLabel(
  path: Pick<
    CanvasRenderingContext2D,
    "moveTo" | "lineTo" | "quadraticCurveTo" | "closePath"
  >,
) {
  path.moveTo(CORNER, 0);
  path.lineTo(1 - CORNER, 0);
  path.quadraticCurveTo(1, 0, 1, CORNER);
  path.lineTo(1, 1 - CORNER);
  path.quadraticCurveTo(1, 1, 1 - CORNER, 1);
  path.lineTo(NOTCH_X, 1);
  path.lineTo(0, NOTCH_Y);
  path.lineTo(0, CORNER);
  path.quadraticCurveTo(0, 0, CORNER, 0);
  path.closePath();
}

const pct = (value: number) => `${Number((value * 100).toFixed(2))}%`;

/** Même contour en `clip-path` CSS (coins arrondis approchés par un pan). */
export const CARTRIDGE_LABEL_CLIP_PATH = `polygon(${[
  [CORNER, 0],
  [1 - CORNER, 0],
  [1, CORNER],
  [1, 1 - CORNER],
  [1 - CORNER, 1],
  [NOTCH_X, 1],
  [0, NOTCH_Y],
  [0, CORNER],
]
  .map(([x, y]) => `${pct(x)} ${pct(y)}`)
  .join(", ")})`;

/** Cadre type de l'étiquette dans la photo d'une cartouche entière. */
const PHOTO_LABEL_FALLBACK: LabelCrop = {
  left: 0.09,
  top: 0.045,
  width: 0.82,
  height: 0.84,
};

const FULL_IMAGE: LabelCrop = { left: 0, top: 0, width: 1, height: 1 };

/** Cadre lu dans la photo, sinon le cadre type. */
export function photoLabelCrop(read: LabelCrop | null): LabelCrop {
  return read ?? PHOTO_LABEL_FALLBACK;
}

/**
 * Cadre de l'étiquette dans une image chargée : l'image entière pour une
 * étiquette seule, la zone lue dans les pixels pour une photo.
 */
export function cartridgeLabelCrop(
  image: HTMLImageElement,
  fit: "label" | "photo",
): LabelCrop {
  return fit === "label" ? FULL_IMAGE : photoLabelCrop(readLabelCrop(image));
}

/** Cadre de l'étiquette lu dans la photo ; `null` si l'image est illisible. */
function readLabelCrop(image: HTMLImageElement): LabelCrop | null {
  const pixels = readImagePixels(image);
  return pixels ? detectCartridgeLabelCrop(pixels) : null;
}
