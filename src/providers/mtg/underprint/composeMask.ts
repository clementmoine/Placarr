/**
 * Empile les morceaux d'un masque au format de la carte entière, comme le
 * client : fond mat, illustration, cadre, puis tout ce qui dépasse sur le bord
 * est retiré. Clair = brillant.
 */
import type { CardBox } from "./frameCatalogue";

/** Repère des coordonnées du client. */
export const UNDERPRINT_FRAME = { width: 744, height: 1039 } as const;
const MATTE = { r: 0, g: 0, b: 0 };

export async function composeUnderprint(input: {
  art: { image: Buffer; box: CardBox };
  layers: readonly Buffer[];
  border: Buffer | null;
}): Promise<Buffer> {
  const { default: sharp } = await import("sharp");
  const [x, y, width, height] = input.art.box;
  const art = await sharp(input.art.image)
    .resize(Math.round(width), Math.round(height), { fit: "fill" })
    .png()
    .toBuffer();
  const stacked = await sharp({
    create: {
      ...UNDERPRINT_FRAME,
      channels: 4,
      background: { ...MATTE, alpha: 1 },
    },
  })
    .composite([
      { input: art, left: Math.round(x), top: Math.round(y) },
      ...input.layers.map((layer) => ({ input: layer })),
      ...(input.border
        ? [{ input: input.border, blend: "dest-in" as const }]
        : []),
    ])
    .png()
    .toBuffer();
  return sharp(stacked)
    .flatten({ background: MATTE })
    .toColourspace("b-w")
    .webp({ quality: 90 })
    .toBuffer();
}
