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

/** Étiquette d'une carte de jeu : presque toute la face, sous un rebord. */
const CARD_LABEL: LabelCrop = {
  left: 0.08,
  top: 0.06,
  width: 0.84,
  height: 0.86,
};
/** Étiquette d'une cartouche à connecteur : le haut de la face. */
const CARTRIDGE_LABEL: LabelCrop = {
  left: 0.12,
  top: 0.1,
  width: 0.76,
  height: 0.62,
};

const SHAPES: Record<string, ShapeSpec> = {
  ds: {
    aspect: "33 / 36",
    depth: "7px",
    radius: "4% 4% 4% 11%",
    backRadius: "4% 4% 11% 4%",
    isCard: true,
  },
  "3ds": { aspect: "34 / 35", depth: "7px", isCard: true },
  switch: { aspect: "21 / 31", depth: "6px", isCard: true },
  gb: { aspect: "57 / 65", depth: "14px" },
  gbc: { aspect: "57 / 65", depth: "14px" },
  gba: {
    aspect: "60 / 34",
    depth: "13px",
    labelWindow: { left: 0.1, top: 0.14, width: 0.8, height: 0.72 },
  },
  nes: { aspect: "120 / 133", depth: "24px" },
  snes: { aspect: "135 / 88", depth: "20px" },
  n64: { aspect: "117 / 76", depth: "19px" },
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
    labelWindow: spec.labelWindow ?? (isCard ? CARD_LABEL : CARTRIDGE_LABEL),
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
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  if (!width || !height) return null;
  // Une image réduite suffit à situer l'étiquette.
  const scale = Math.min(1, 256 / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  try {
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    return detectCartridgeLabelCrop(pixels);
  } catch {
    // Image d'une autre origine sans CORS : pixels illisibles.
    return null;
  }
}

/**
 * Position CSS de l'image dans la fenêtre d'étiquette pour que la zone
 * `crop` de l'image la remplisse exactement (même calcul que le `drawImage`
 * du modèle 3D).
 */
export function labelImagePlacement(crop: LabelCrop): {
  left: string;
  top: string;
  width: string;
  height: string;
} {
  return {
    left: pct(-crop.left / crop.width),
    top: pct(-crop.top / crop.height),
    width: pct(1 / crop.width),
    height: pct(1 / crop.height),
  };
}
