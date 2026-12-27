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
  /** Part haute de l'étiquette repliée sur le dessus, invisible de face. */
  labelFold: number;
  labelRadius?: string;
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
    labelWindow: { left: 0.411, top: 0.005, width: 0.449, height: 0.672 },
  },
  famicom: {
    aspect: "1.520",
    depth: "16px",
    labelWindow: { left: 0.074, top: 0.104, width: 0.852, height: 0.633 },
  },
  snes: {
    aspect: "1.665",
    depth: "20px",
    labelWindow: { left: 0.132, top: 0.018, width: 0.758, height: 0.507 },
  },
  "snes-us": {
    aspect: "1.546",
    depth: "20px",
    labelWindow: { left: 0.177, top: 0.017, width: 0.647, height: 0.432 },
  },
  n64: {
    aspect: "1.539",
    depth: "19px",
    labelWindow: { left: 0.262, top: 0.091, width: 0.474, height: 0.842 },
  },
  megadrive: {
    aspect: "1.553",
    depth: "15px",
    // L'étiquette passe l'arrondi du haut ; la marge de la face est en bas.
    labelWindow: { left: 0.099, top: 0, width: 0.802, height: 0.891 },
    labelFold: 0.079,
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
  // Fenêtre mesurée dans le renfoncement du modèle psvita.glb.
  psvita: {
    aspect: "0.71",
    depth: "5px",
    radius: "48% 48% 3% 13% / 9% 9% 2% 13%",
    backRadius: "48% 48% 13% 3% / 9% 9% 13% 2%",
    labelRadius: "50% 50% 3% 3% / 7% 7% 2% 2%",
    isCard: true,
    labelWindow: { left: 0.072, top: 0.067, width: 0.848, height: 0.808 },
  },
  // Mesurée sur son modèle 3D (`atari2600.glb`) ; les scans LaunchBox
  // donnaient la même chose à 1,5 % près (face 0,822, étiquette 0,866 × 0,872) :
  // https://images.launchbox-app.com/666ee28b-2263-4819-8882-5d0afac7eadf.png
  atari2600: {
    aspect: "0.836",
    depth: "22px",
    radius: "3%",
    labelWindow: { left: 0.053, top: 0.065, width: 0.893, height: 0.864 },
  },
  // Mesurée sur son modèle 3D (`neogeo.glb`, coque AES), dont la fenêtre tombe
  // à 1,5 mm de celle d'une vraie cartouche (photo citée dans
  // docs/backlog/2026-12-21-modeles-3d-vita-neogeo.md).
  // L'autocollant s'enroule sur l'arête du haut ; un scan à plat (600 × 441)
  // contient ce repli.
  neogeo: {
    aspect: "1.344",
    depth: "18px",
    labelWindow: { left: 0.261, top: 0, width: 0.477, height: 0.433 },
    labelFold: 0.081,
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
    labelFold: spec.labelFold ?? 0,
    labelRadius: spec.labelRadius,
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

/** Écarts entre les scans de face et les UV / la fenêtre du modèle. */
const PHOTO_LABEL_FRAMES: Record<string, LabelCrop> = {
  gb: { left: 0.154, top: 0.289, width: 0.685, height: 0.58 },
  gba: { left: 0.125, top: 0.22, width: 0.75, height: 0.666 },
  nes: { left: 0.405, top: 0.006, width: 0.506, height: 0.68 },
  megadrive: { left: 0.135, top: 0, width: 0.733, height: 0.905 },
  psvita: { left: 0.105, top: 0.09, width: 0.79, height: 0.76 },
  neogeo: { left: 0.278, top: 0.03, width: 0.447, height: 0.415 },
  atari2600: { left: 0.066, top: 0.065, width: 0.862, height: 0.864 },
};

/** Un seul bord peut se confondre avec la coque ou une bande imprimée. */
export function photoLabelCrop(
  read: LabelCrop | null,
  platformKey?: string | null,
): LabelCrop {
  const key = platformKey ?? "";
  const typical = PHOTO_LABEL_FRAMES[key] ?? SHAPES[key]?.labelWindow;
  if (!typical) return read ?? PHOTO_LABEL_FALLBACK;
  if (!read) return typical;
  // Sur Vita, le fond sombre de certaines étiquettes se confond avec la coque :
  // la détection peut prendre les bords du titre pour ceux de l'étiquette.
  const sideTolerance = key === "psvita" ? 0.04 : 0.08;
  const edge = (measured: number, expected: number, tolerance = 0.08) =>
    Math.abs(measured - expected) <= tolerance ? measured : expected;
  const left = edge(read.left, typical.left, sideTolerance);
  const top = edge(read.top, typical.top);
  const right = edge(
    read.left + read.width,
    typical.left + typical.width,
    sideTolerance,
  );
  const bottom = edge(read.top + read.height, typical.top + typical.height);
  if (right <= left || bottom <= top) return typical;
  return { left, top, width: right - left, height: bottom - top };
}

/**
 * Cadre, dans une image chargée, de l'étiquette vue de face : la zone lue dans
 * les pixels pour une photo ; pour une étiquette seule, l'image entière moins
 * la part repliée sur le dessus.
 */
export function cartridgeLabelCrop(
  image: HTMLImageElement,
  fit: "label" | "photo",
  platformKey?: string | null,
): LabelCrop {
  if (fit === "photo") return photoLabelCrop(readLabelCrop(image), platformKey);
  const { labelFold } = cartridgeShape(platformKey);
  return { ...FULL_IMAGE, top: labelFold, height: 1 - labelFold };
}

/** Écart toléré entre le cadre lu et le cadre type, par bord (fraction). */
const END_FRAME_TOLERANCE = 0.05;

/**
 * Cadre de l'étiquette dans la photo du dessus d'une cartouche : celui lu
 * dans les pixels s'il reste proche du cadre type (une étiquette sombre sur
 * coque sombre ou très claire trompe la lecture), sinon le cadre type.
 */
export function endLabelCrop(
  read: LabelCrop | null,
  typical: LabelCrop,
): LabelCrop {
  if (!read) return typical;
  const edges = (crop: LabelCrop) => [
    crop.left,
    crop.top,
    crop.left + crop.width,
    crop.top + crop.height,
  ];
  const typicalEdges = edges(typical);
  const close = edges(read).every(
    (edge, index) =>
      Math.abs(edge - typicalEdges[index]) <= END_FRAME_TOLERANCE,
  );
  return close ? read : typical;
}

export function cartridgeEndLabelCrop(
  image: HTMLImageElement,
  typical: LabelCrop,
): LabelCrop {
  return endLabelCrop(readLabelCrop(image), typical);
}

/** Cadre de l'étiquette lu dans la photo ; `null` si l'image est illisible. */
function readLabelCrop(image: HTMLImageElement): LabelCrop | null {
  const pixels = readImagePixels(image);
  return pixels ? detectCartridgeLabelCrop(pixels) : null;
}
