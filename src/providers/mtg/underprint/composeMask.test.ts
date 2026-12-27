import sharp, { type Color } from "sharp";
import { describe, expect, it } from "vitest";

import { composeUnderprint, UNDERPRINT_FRAME } from "./composeMask";

const { width, height } = UNDERPRINT_FRAME;
const plate = (color: Color, w: number = width, h: number = height) =>
  sharp({ create: { width: w, height: h, channels: 4, background: color } });
const white = { r: 255, g: 255, b: 255, alpha: 1 };
const clear = { r: 0, g: 0, b: 0, alpha: 0 };

describe("composeUnderprint", () => {
  it("replace l'illustration dans la carte et laisse le bord mat", async () => {
    // Cadre gris percé au centre, comme celui du client.
    const frame = await plate({ r: 100, g: 100, b: 100, alpha: 1 })
      .composite([
        {
          input: await plate(white, 629, 461).png().toBuffer(),
          left: 58,
          top: 117,
          blend: "dest-out",
        },
      ])
      .png()
      .toBuffer();
    // Le bord extérieur du client : transparent, donc hors du foil.
    const border = await plate(clear)
      .composite([
        {
          input: await plate(white, width - 60, height - 60)
            .png()
            .toBuffer(),
          left: 30,
          top: 30,
        },
      ])
      .png()
      .toBuffer();
    const mask = await composeUnderprint({
      art: {
        image: await plate(white, 629, 461).jpeg().toBuffer(),
        box: [57.5, 116.5, 629, 461],
      },
      layers: [frame],
      border,
    });

    const { data, info } = await sharp(mask)
      .greyscale()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const at = (x: number, y: number) =>
      data[(y * info.width + x) * info.channels]!;
    expect([info.width, info.height]).toEqual([width, height]);
    expect(at(5, 5)).toBeLessThan(6);
    expect(at(370, 350)).toBeGreaterThan(249);
    expect(Math.abs(at(370, 800) - 100)).toBeLessThan(6);
    expect(at(45, 350)).toBeLessThan(110);
  });
});
