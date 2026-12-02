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
