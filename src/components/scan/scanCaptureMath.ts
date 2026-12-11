/**
 * Calculs purs de la capture de scan : score d'une correspondance, clé
 * d'illustration d'un tirage, et cadre envoyé à l'identification.
 */

/** Les correspondances DINOv2 en direct tombent vers 120–380 (milli-dissemblance, pas un cosinus). */
const EMBED_SCORE_CEILING = 500;

/** Distance d'une correspondance → score de 0 à 1 (embedding ou dHash). */
export function distanceToScore(distance: number, method?: string): number {
  if (method === "embed") {
    return Math.max(0, Math.min(1, 1 - distance / EMBED_SCORE_CEILING));
  }
  // dHash hammings often 0..40
  return Math.max(0, Math.min(1, 1 - distance / 28));
}

/** L'illustration d'un tirage : sa clé avant la langue (`/`) ou la variante (`#`). */
export function artKeyOf(printKey: string): string {
  const slash = printKey.indexOf("/");
  if (slash > 0) return printKey.slice(0, slash);
  const hash = printKey.indexOf("#");
  if (hash > 0) return printKey.slice(0, hash);
  return printKey;
}

export type VideoRegion = {
  left: number;
  top: number;
  width: number;
  height: number;
};

/** Only crop to a live AABB when it looks like a stable card window. */
export function aabbSafeForIdentifyCrop(
  region: VideoRegion,
  videoW: number,
  videoH: number,
): boolean {
  if (region.width < 64 || region.height < 64) return false;
  const ar = region.width / region.height;
  // Portrait card ~0.72; reject wildly skewed classical blobs.
  if (ar < 0.55 || ar > 0.9) return false;
  const frac = (region.width * region.height) / (videoW * videoH);
  // Match live overlay gate (~0.78 coverage) so a painted quad can be cropped.
  if (frac < 0.08 || frac > 0.78) return false;
  return true;
}

/**
 * Cadre de l'image envoyé à l'identification : la carte détectée avec 6 % de
 * marge quand sa fenêtre est sûre, sinon l'image entière (un mauvais blob,
 * fréquent sur les illustrations violettes ou sombres, empoisonne
 * l'embedding — mieux vaut l'image entière et le redressement serveur).
 */
export function identifyCropRect(
  region: VideoRegion | null | undefined,
  width: number,
  height: number,
): { sx: number; sy: number; sw: number; sh: number } {
  if (!region || !aabbSafeForIdentifyCrop(region, width, height)) {
    return { sx: 0, sy: 0, sw: width, sh: height };
  }
  const padX = region.width * 0.06;
  const padY = region.height * 0.06;
  const sx = Math.max(0, Math.floor(region.left - padX));
  const sy = Math.max(0, Math.floor(region.top - padY));
  const ex = Math.min(width, Math.ceil(region.left + region.width + padX));
  const ey = Math.min(height, Math.ceil(region.top + region.height + padY));
  return { sx, sy, sw: Math.max(48, ex - sx), sh: Math.max(48, ey - sy) };
}
