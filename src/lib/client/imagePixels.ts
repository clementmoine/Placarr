import { DHASH_GRID, dHashFromGrey } from "@/core/enrich/media/dHash";

/**
 * Pixels d'une image chargée, réduite pour l'analyse (cadre d'étiquette d'une
 * cartouche, marges d'une affiche). Un seul endroit qui passe par un canvas.
 * `null` quand l'image n'est pas lisible : pas encore décodée, ou d'une autre
 * origine sans CORS (canvas « tainted »).
 */
export function readImagePixels(
  image: HTMLImageElement,
  maxSide = 256,
): ImageData | null {
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  if (!width || !height) return null;
  // Une image réduite suffit à situer un cadre.
  const scale = Math.min(1, maxSide / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  try {
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return context.getImageData(0, 0, canvas.width, canvas.height);
  } catch {
    return null;
  }
}

/**
 * Empreinte perceptuelle (dHash, ADR-042) d'une image chargée, même formule
 * que celle posée sur les attachements au stockage ; `null` si illisible.
 */
export function readImageDHash(image: HTMLImageElement): string | null {
  if (!image.naturalWidth || !image.naturalHeight) return null;
  const { width, height } = DHASH_GRID;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  try {
    context.imageSmoothingQuality = "high";
    context.drawImage(image, 0, 0, width, height);
    const { data } = context.getImageData(0, 0, width, height);
    const grey = new Uint8Array(width * height);
    for (let i = 0; i < grey.length; i++) {
      // Luminance Rec. 709, comme le gris de sharp.
      grey[i] = Math.round(
        0.2126 * data[i * 4] +
          0.7152 * data[i * 4 + 1] +
          0.0722 * data[i * 4 + 2],
      );
    }
    return dHashFromGrey(grey);
  } catch {
    return null;
  }
}
