import { luminanceRgb } from "../luminance";

/**
 * Encre : sous la première luminance elle est noire et opaque, au-dessus de la
 * seconde le foil passe au travers. Entre les deux, le bord des lettres.
 */
const INK = [50, 100] as const;

const linearToSrgb = (light: number) =>
  light <= 0.0031308 ? light * 12.92 : 1.055 * light ** (1 / 2.4) - 0.055;

/**
 * Plafonne sur place la force d'un masque RGBA : un gris déjà plus faible, donc
 * dosé par le client, reste tel quel. `dose` est en lumière, comme le shader lit
 * le masque ; `art`, la face de même taille, éteint le foil sous
 * l'encre noire.
 */
export function doseFoilMask(
  mask: Uint8ClampedArray,
  { dose, art }: { dose: number; art?: ArrayLike<number> | null },
): void {
  const most = 255 * linearToSrgb(dose);
  const [black, clear] = INK;
  for (let i = 0; i < mask.length; i += 4) {
    let keep = 1;
    if (art) {
      const light = luminanceRgb(art[i]!, art[i + 1]!, art[i + 2]!);
      keep = Math.min(1, Math.max(0, (light - black) / (clear - black)));
    }
    for (let c = i; c < i + 3; c += 1)
      mask[c] = Math.min(mask[c]!, most) * keep;
  }
}

function pixelsOf(image: ImageBitmap, width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(image, 0, 0, width, height);
  return { canvas, ctx, pixels: ctx.getImageData(0, 0, width, height) };
}

/** Le masque dosé, ou l'image reçue quand le navigateur ne donne pas de canvas. */
export async function dosedMaskBitmap(
  mask: ImageBitmap,
  dose: number,
  art: ImageBitmap | null,
): Promise<ImageBitmap> {
  const { width, height } = mask;
  const target = pixelsOf(mask, width, height);
  if (!target) return mask;
  doseFoilMask(target.pixels.data, {
    dose,
    art: art && pixelsOf(art, width, height)?.pixels.data,
  });
  target.ctx.putImageData(target.pixels, 0, 0);
  return createImageBitmap(target.canvas, { colorSpaceConversion: "none" });
}
