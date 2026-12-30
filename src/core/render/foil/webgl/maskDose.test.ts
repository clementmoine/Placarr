import { describe, expect, it } from "vitest";

import { doseFoilMask } from "./maskDose";

const grey = (...values: number[]) =>
  Uint8ClampedArray.from(values.flatMap((v) => [v, v, v, 255]));
const reds = (data: Uint8ClampedArray) =>
  [...data].filter((_, i) => i % 4 === 0);

describe("dose d'un masque de foil", () => {
  it("dose en lumière, comme le shader lit le masque", () => {
    const mask = grey(255, 0);
    doseFoilMask(mask, { dose: 0.5 });
    // 0,5 en lumière = 188 en sRGB, pas 128.
    expect(reds(mask)).toEqual([188, 0]);
    expect(mask[3]).toBe(255);
  });

  it("garde l'encre noire opaque : pas de foil dessus, la couleur en garde", () => {
    const mask = grey(255, 255, 255);
    const ink = grey(20, 75, 200);
    doseFoilMask(mask, { dose: 1, art: ink });
    const [black, edge, colour] = reds(mask);
    expect(black).toBe(0);
    expect(edge).toBeGreaterThan(60);
    expect(edge).toBeLessThan(200);
    expect(colour).toBe(255);
  });

  it("plafonne : une plaque du client, déjà dosée, n'est pas dosée deux fois", () => {
    const mask = grey(255, 150, 40);
    doseFoilMask(mask, { dose: 0.5 });
    expect(reds(mask)).toEqual([188, 150, 40]);
  });

  it("ne change rien à pleine dose", () => {
    const mask = grey(255, 90, 0);
    doseFoilMask(mask, { dose: 1 });
    expect(reds(mask)).toEqual([255, 90, 0]);
  });
});
