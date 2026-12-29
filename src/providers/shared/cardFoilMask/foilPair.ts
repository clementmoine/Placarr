/**
 * Où brille une carte que l'éditeur montre aussi sans foil : ce qui change
 * entre les deux images. C'est une mesure, pas un fichier d'éditeur : un reflet
 * neutre laisse une trace mate.
 */
import sharp from "sharp";

export type FoilPairSettings = {
  width: number;
  height: number;
  /** Flou qui annule le bruit de compression et un calage au pixel près. */
  blur: number;
  /** Plus petit écart retenu, de 0 à 255. */
  minShift: number;
};

/** Deux images RVB brutes au même format → masque WebP et part éclairée. */
export async function foilPairMask(
  plain: Buffer,
  shiny: Buffer,
  { width, height, blur, minShift }: FoilPairSettings,
): Promise<{ mask: Buffer; lit: number }> {
  const shift = Buffer.from(
    Uint8ClampedArray.from(plain, (value, i) => 128 + shiny[i]! - value),
  );
  const smooth = await sharp(shift, { raw: { width, height, channels: 3 } })
    .blur(blur)
    .raw()
    .toBuffer();
  const zone = Buffer.alloc(width * height);
  for (let i = 0; i < smooth.length; i += 1) {
    if (Math.abs(smooth[i]! - 128) >= minShift) zone[Math.floor(i / 3)] = 255;
  }
  const mask = await sharp(zone, { raw: { width, height, channels: 1 } })
    .blur(1.2)
    .webp({ lossless: true })
    .toBuffer();
  return {
    mask,
    lit: zone.reduce((sum, value) => sum + value, 0) / 255 / zone.length,
  };
}
