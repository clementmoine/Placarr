import {
  lenticularGridKey,
  type LenticularGrid,
} from "@/core/render/kayouLenticularArt";
import {
  measureLenticularSheet,
  type LenticularSheet,
} from "@/core/render/lenticular/sheet";
import { createTtlCache } from "@/lib/cache";
import { readImagePixels } from "@/lib/client/imagePixels";

/** Une même planche sert à la tuile, à la fiche et au plein écran. */
const sheets = createTtlCache<LenticularSheet>({
  ttlMs: 60 * 60 * 1000,
  max: 300,
});

/** Mesure la planche d'une image déjà chargée, une seule fois par image. */
export function readLenticularSheet(
  image: HTMLImageElement,
  grid: LenticularGrid,
  cropProfile?: string | null,
): LenticularSheet {
  const key = [image.src, lenticularGridKey(grid), cropProfile ?? ""].join(
    "\0",
  );
  const known = sheets.get(key);
  if (known) return known;
  const natural = { w: image.naturalWidth, h: image.naturalHeight };
  const sheet = measureLenticularSheet(
    // En pleine taille : les marges se comptent en pixels de la planche.
    readImagePixels(image, Number.POSITIVE_INFINITY),
    natural,
    grid,
    cropProfile,
  );
  sheets.set(key, sheet);
  return sheet;
}

/** Charge une planche et la mesure. */
export async function loadLenticularSheet(
  url: string,
  grid: LenticularGrid,
  cropProfile?: string | null,
): Promise<{ image: HTMLImageElement; sheet: LenticularSheet }> {
  const image = new Image();
  image.src = url;
  await image.decode();
  return { image, sheet: readLenticularSheet(image, grid, cropProfile) };
}
