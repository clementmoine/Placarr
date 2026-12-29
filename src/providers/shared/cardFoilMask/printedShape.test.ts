import { describe, expect, it } from "vitest";

import { foilMask, MASK_FRAME } from "./foilMask";
import { printedShape } from "./printedShape";

const { width, height } = MASK_FRAME;
const window = [50, 50, 250, 200] as const;
/** Un L, et une pastille dont seul le centre change d'une carte à l'autre. */
const letter = (x: number, y: number) =>
  (x >= 80 && x < 92 && y >= 80 && y < 140) ||
  (x >= 80 && x < 120 && y >= 128 && y < 140);
const badge = (x: number, y: number) => (x - 200) ** 2 + (y - 100) ** 2 < 900;
const symbol = (x: number, y: number) =>
  Math.abs(x - 200) < 6 && Math.abs(y - 100) < 6;

function card(seed: number) {
  const rgb = new Uint8Array(3 * width * height).fill(200);
  for (let y = window[1]; y < window[3]; y += 1) {
    for (let x = window[0]; x < window[2]; x += 1) {
      const noise =
        Math.imul((x >> 3) * 31 + (y >> 3) * 17 + seed * 101, 2654435761) >>>
        24;
      const own = symbol(x, y) || !(letter(x, y) || badge(x, y));
      rgb.fill(own ? noise : 20, 3 * (y * width + x), 3 * (y * width + x) + 3);
    }
  }
  return rgb;
}

describe("printedShape", () => {
  const sisters = Array.from({ length: 12 }, (_, i) => card(i + 1));
  const printed = printedShape(card(0), sisters, window);
  const at = (x: number, y: number) => printed[y * width + x]!;

  it("suit le contour d'une lettre au lieu d'en faire un bloc", () => {
    expect(at(86, 100)).toBe(255);
    expect(at(110, 134)).toBe(255);
    expect(at(110, 100)).toBe(0); // dans le rectangle du L, hors de la lettre
  });

  it("bouche le centre d'une pastille quand seul son symbole change", () => {
    expect(at(185, 100)).toBe(255);
    expect(at(200, 100)).toBe(255);
    expect(at(150, 180)).toBe(0);
  });

  it("laisse mat dans le masque ce qui est imprimé sur le dessin", () => {
    const nobody = new Uint8Array(200 * 150);
    const mask = foilMask({ window }, nobody, printed);
    expect(mask[100 * width + 86]).toBe(0);
    expect(mask[100 * width + 110]).toBe(255);
  });
});
