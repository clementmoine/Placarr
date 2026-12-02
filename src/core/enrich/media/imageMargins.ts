/**
 * Marges neutres d'une image (transparence, aplat clair ou sombre uni) et cadre
 * du contenu qu'elles entourent. Fonction pure sur des pixels RGBA : le serveur
 * (sharp — classement par taille du contenu, suggestion de recadrage) et le
 * navigateur (cadrage à l'affichage, fichier intact) lisent la même règle.
 */
const LIGHT_BACKGROUND_LUMINANCE = 242;
const LIGHT_BACKGROUND_MAX_DELTA = 28;
const DARK_BACKGROUND_LUMINANCE = 18;
const DARK_BACKGROUND_MAX_DELTA = 28;
/** Moins que ça de marge totale (px) : rien à rogner. */
const MIN_CROP_PIXELS = 4;
/** Un « contenu » plus petit que ça sur un axe : lecture ratée. */
const MIN_RETAINED_RATIO = 0.45;

export type PixelGrid = {
  data: ArrayLike<number>;
  width: number;
  height: number;
  /** Canaux par pixel (4 = RGBA, défaut). */
  channels?: number;
};

export type ContentBox = {
  left: number;
  top: number;
  width: number;
  height: number;
};

export type MarginOptions = {
  minMarginPixels?: number;
  /** Seuil de luminance d'un fond clair (plus bas pour un fond de scanner cassé). */
  lightLuminanceThreshold?: number;
};

function isNeutral(
  red: number,
  green: number,
  blue: number,
  threshold: number,
  maxDelta: number,
  mode: "light" | "dark",
): boolean {
  const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
  const luminance = (red + green + blue) / 3;
  return (
    spread <= maxDelta &&
    (mode === "light" ? luminance >= threshold : luminance <= threshold)
  );
}

/** Pixel de marge : transparent, ou aplat neutre clair ou sombre. */
export function isMarginPixel(
  red: number,
  green: number,
  blue: number,
  alpha: number,
  lightLuminanceThreshold = LIGHT_BACKGROUND_LUMINANCE,
): boolean {
  if (alpha < 12) return true;
  return (
    isNeutral(
      red,
      green,
      blue,
      lightLuminanceThreshold,
      LIGHT_BACKGROUND_MAX_DELTA,
      "light",
    ) ||
    isNeutral(
      red,
      green,
      blue,
      DARK_BACKGROUND_LUMINANCE,
      DARK_BACKGROUND_MAX_DELTA,
      "dark",
    )
  );
}

/** Cadre du contenu en pixels, `null` quand il n'y a rien à rogner. */
export function contentBox(
  pixels: PixelGrid,
  options: MarginOptions = {},
): ContentBox | null {
  const { data, width, height } = pixels;
  const channels = pixels.channels ?? 4;
  const minMargin = options.minMarginPixels ?? MIN_CROP_PIXELS;
  const light = options.lightLuminanceThreshold ?? LIGHT_BACKGROUND_LUMINANCE;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * channels;
      const alpha = channels >= 4 ? (data[offset + 3] ?? 255) : 255;
      if (
        isMarginPixel(
          data[offset] ?? 0,
          data[offset + 1] ?? 0,
          data[offset + 2] ?? 0,
          alpha,
          light,
        )
      ) {
        continue;
      }
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < minX || maxY < minY) return null;
  const box = {
    left: minX,
    top: minY,
    width: maxX - minX + 1,
    height: maxY - minY + 1,
  };
  if (width - box.width < minMargin && height - box.height < minMargin) {
    return null;
  }
  if (
    box.width / width < MIN_RETAINED_RATIO ||
    box.height / height < MIN_RETAINED_RATIO
  ) {
    return null;
  }
  return box;
}

/** Même cadre en fractions de l'image (0–1), pour cadrer à l'affichage. */
export function contentBoxFraction(
  pixels: PixelGrid,
  options: MarginOptions = {},
): ContentBox | null {
  const box = contentBox(pixels, options);
  if (!box) return null;
  return {
    left: box.left / pixels.width,
    top: box.top / pixels.height,
    width: box.width / pixels.width,
    height: box.height / pixels.height,
  };
}
