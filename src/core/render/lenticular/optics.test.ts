import { describe, expect, it } from "vitest";

import { lensGrid, nextFaceMask, nextFaceWeight, TRANSITION } from "./optics";

const across = Array.from({ length: 401 }, (_, i) => i / 400);

describe("nextFaceWeight", () => {
  it("montre une seule image, sur toute la carte, quand la vue est sur elle", () => {
    for (const s of across) {
      expect(nextFaceWeight(0, s)).toBe(0);
      expect(nextFaceWeight(1, s)).toBe(1);
    }
  });

  it("garde l'image nette avec le retard propre à chaque lentille", () => {
    expect(
      TRANSITION.blend + TRANSITION.sweep + TRANSITION.lens,
    ).toBeLessThanOrEqual(1);
  });

  it("passe sans marche : deux points voisins ne diffèrent jamais d'un coup", () => {
    for (let fraction = 0; fraction <= 1; fraction += 0.05) {
      const weights = across.map((s) => nextFaceWeight(fraction, s));
      for (let i = 1; i < weights.length; i += 1) {
        expect(Math.abs(weights[i]! - weights[i - 1]!)).toBeLessThan(0.01);
      }
    }
  });

  it("mélange les deux images au milieu, et traverse la carte dans un seul sens", () => {
    expect(nextFaceWeight(0.5, 0.5)).toBeCloseTo(0.5, 5);
    const weights = across.map((s) => nextFaceWeight(0.5, s));
    expect(weights[0]).toBeGreaterThan(0);
    expect(weights.at(-1)).toBeLessThan(1);
    expect([...weights].sort((a, b) => a - b)).toEqual(weights);
  });
});

describe("nextFaceMask", () => {
  it("n'a rien à dessiner sur une image", () => {
    expect(nextFaceMask("x", 0)).toBe("hidden");
    expect(nextFaceMask("x", 1)).toBe("opaque");
  });

  it("est un seul dégradé, jamais des tranches", () => {
    const mask = nextFaceMask("y", 0.5);
    expect(mask).toMatch(/^linear-gradient\(to bottom, /);
    const alphas = [...mask.matchAll(/rgba\(0,0,0,([\d.]+)\)/g)].map((m) =>
      Number(m[1]),
    );
    expect(alphas.length).toBeGreaterThan(8);
    for (let i = 1; i < alphas.length; i += 1) {
      expect(alphas[i]! - alphas[i - 1]!).toBeGreaterThanOrEqual(0);
      expect(alphas[i]! - alphas[i - 1]!).toBeLessThan(0.2);
    }
  });
});

describe("lensGrid", () => {
  it("tait la trame plus fine que l'écran : pas de moiré sur une tuile", () => {
    expect(lensGrid(183, 131)).toEqual({ pitchPx: 0, detail: 0 });
  });

  it("suit la taille de la carte, en pixels entiers", () => {
    const zoom = lensGrid(1170, 838);
    const large = lensGrid(2340, 1676);
    expect(Number.isInteger(zoom.pitchPx)).toBe(true);
    expect(large.pitchPx / zoom.pitchPx).toBeCloseTo(2, 0);
    expect(large.detail).toBeGreaterThanOrEqual(zoom.detail);
    // Bien plus fin que les 40 tranches d'avant.
    expect(1170 / zoom.pitchPx).toBeGreaterThan(200);
  });

  it("ne dépend pas du sens de la carte", () => {
    expect(lensGrid(838, 1170)).toEqual(lensGrid(1170, 838));
  });
});
