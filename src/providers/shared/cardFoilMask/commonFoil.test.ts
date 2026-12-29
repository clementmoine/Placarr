import { describe, expect, it } from "vitest";

import { type ColorPlanes, commonFoil, type FoilTwin } from "./commonFoil";

const WIDTH = 60;
const HEIGHT = 80;
const FOIL = [0.9, 0.85, 0.6];
type At = (x: number, y: number) => number;

const planes = (value: (c: number, x: number, y: number) => number) =>
  [0, 1, 2].map((c) =>
    Float32Array.from({ length: WIDTH * HEIGHT }, (_, i) =>
      value(c, i % WIDTH, Math.floor(i / WIDTH)),
    ),
  ) as unknown as ColorPlanes;

/** Carte unie, éclairée là où `lit` le dit, par un reflet de force `force`. */
const twin = (color: number[], lit: At, force: At = () => 0.8): FoilTwin => ({
  plain: planes((c) => color[c]!),
  shiny: planes(
    (c, x, y) => color[c]! + lit(x, y) * force(x, y) * (FOIL[c]! - color[c]!),
  ),
});
const left: At = (x) => (x < WIDTH / 2 ? 1 : 0);
const right: At = (x) => 1 - left(x, 0);
const COLORS = [
  [0.2, 0.1, 0.4],
  [0.1, 0.3, 0.2],
  [0.4, 0.2, 0.1],
  [0.3, 0.3, 0.35],
];
const at = (zone: Float32Array, x: number) => zone[40 * WIDTH + x]!;

describe("reflet commun à plusieurs cartes", () => {
  it("rend à chaque carte sa zone, quelle que soit sa couleur", () => {
    const { zones, explained } = commonFoil(
      COLORS.map((color, i) => twin(color, i % 2 ? right : left)),
      WIDTH,
      HEIGHT,
    );
    expect(explained).toBeGreaterThan(0.95);
    zones.forEach((zone, i) => {
      const [on, off] = i % 2 ? [48, 12] : [12, 48];
      expect(at(zone, on)).toBeGreaterThan(0.85);
      expect(at(zone, off)).toBeLessThan(0.1);
    });
  });

  it("ne prend pas un reflet plus faible pour une zone mate", () => {
    // Le reflet baisse de haut en bas, sur toutes les cartes.
    const fading: At = (_, y) => 0.9 - (0.5 * y) / HEIGHT;
    const { zones } = commonFoil(
      COLORS.map((color) => twin(color, () => 1, fading)),
      WIDTH,
      HEIGHT,
    );
    for (const zone of zones) {
      expect(zone[10 * WIDTH + 30]).toBeGreaterThan(0.8);
      expect(zone[70 * WIDTH + 30]).toBeGreaterThan(0.8);
    }
  });

  it("dit quand aucun reflet commun n'explique les images", () => {
    const scattered = COLORS.map((color, i) => ({
      plain: twin(color, left).plain,
      shiny: planes((c, x, y) =>
        (Math.floor(x / 6) + Math.floor(y / 6) + i + c) % 2 ? 0.95 : 0.02,
      ),
    }));
    expect(commonFoil(scattered, WIDTH, HEIGHT).explained).toBeLessThan(0.9);
  });
});
