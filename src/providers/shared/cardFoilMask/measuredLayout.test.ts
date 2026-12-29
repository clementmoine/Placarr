import { describe, expect, it } from "vitest";

import { MASK_FRAME } from "./foilMask";
import { measuredLayout, THUMB } from "./measuredLayout";

const SCALE = MASK_FRAME.width / THUMB.width;

/** Cadre rouge, dessin qui change d'une carte à l'autre, étiquette bleue posée dessus. */
function card(
  seed: number,
  frame: [number, number, number] = [200, 30, 30],
  veil = false,
) {
  const rgb = new Uint8Array(THUMB.width * THUMB.height * 3);
  for (let y = 0; y < THUMB.height; y += 1) {
    for (let x = 0; x < THUMB.width; x += 1) {
      const art = x >= 10 && x < 110 && y >= 20 && y < 90;
      const label = x >= 10 && x < 40 && y >= 20 && y < 32;
      // Lignes de texte : elles changent aussi, mais entre deux lignes le papier reste.
      const text = x >= 20 && x < 100 && y > 110 && y < 150 && y % 6 === 0;
      const noise =
        (Math.imul(x * 31 + y * 17 + seed * 101, 2654435761) >>> 24) & 255;
      const colour = label
        ? [20, 20, 200]
        : veil && x >= 10 && x < 110 && y >= 90 && y < 100
          ? [120 + noise * 0.6, 90 + noise * 0.6, 60 + noise * 0.6]
          : art || text
            ? [noise, (noise * 7 + seed * 40) & 255, (noise + seed * 90) & 255]
            : frame;
      rgb.set(colour, 3 * (y * THUMB.width + x));
    }
  }
  return rgb;
}

const near = (box: readonly number[], thumb: readonly number[]) =>
  box.forEach((value, i) =>
    expect(Math.abs(value - thumb[i]! * SCALE)).toBeLessThanOrEqual(2 * SCALE),
  );

describe("measuredLayout", () => {
  const sisters = Array.from({ length: 12 }, (_, i) => card(i + 1));

  it("trouve la fenêtre du dessin, étiquette comprise", () => {
    const { layout, cards } = measuredLayout(card(0), sisters)!;
    expect(cards).toBe(12);
    near(layout.window, [10, 20, 110, 90]);
  });

  it("s'arrête au bandeau en transparence sous le dessin", () => {
    const veiled = Array.from({ length: 12 }, (_, i) =>
      card(i + 1, undefined, true),
    );
    const { layout } = measuredLayout(card(0, undefined, true), veiled)!;
    near(layout.window, [10, 20, 110, 90]);
  });

  it("garde le bas d'un dessin qui s'assombrit peu à peu", () => {
    const dusk = (seed: number) => {
      const rgb = card(seed);
      for (let i = 0; i < rgb.length; i += 1) {
        const x = Math.floor(i / 3) % THUMB.width;
        const y = Math.floor(i / 3 / THUMB.width);
        if (x < 10 || x >= 110 || y < 60 || y >= 90) continue;
        rgb[i] = rgb[i]! * (1 - (y - 60) / 60);
      }
      return rgb;
    };
    const others = Array.from({ length: 12 }, (_, i) => dusk(i + 1));
    near(measuredLayout(dusk(0), others)!.layout.window, [10, 20, 110, 90]);
  });

  it("ne regarde que les cartes au même cadre", () => {
    const others = Array.from({ length: 30 }, (_, i) =>
      card(i + 50, [30, 160, 60]),
    );
    const { layout } = measuredLayout(card(0), [...others, ...sisters])!;
    near(layout.window, [10, 20, 110, 90]);
  });

  it("ne dit rien quand trop peu de cartes ont ce cadre", () => {
    expect(measuredLayout(card(0), sisters.slice(0, 3))).toBeNull();
    expect(measuredLayout(card(0, [30, 160, 60]), sisters)).toBeNull();
  });
});
