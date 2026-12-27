import { expect, it } from "vitest";

import { plainLines, rainbow, silver, smooth } from "./houseTextures";

const channel = (data: Uint8Array, at: number) =>
  data.filter((_, i) => i % 3 === at);

it("ne décale pas l'arc-en-ciel d'un reflet uni", () => {
  const plain = plainLines();
  expect(new Set(channel(plain, 0))).toEqual(new Set([0]));
  // Lignes verticales : chaque rangée répète la première.
  const lines = channel(plain, 2);
  expect(lines.slice(128, 256)).toEqual(lines.slice(0, 128));
  expect(new Set(lines).size).toBeGreaterThan(30);
  expect(new Set(channel(smooth(), 2)).size).toBe(1);
});

it("fait un miroir gris, sans couleur ni couture", () => {
  const mirror = silver();
  expect(channel(mirror, 0)).toEqual(channel(mirror, 1));
  expect(channel(mirror, 0)).toEqual(channel(mirror, 2));
  const row = channel(mirror, 0).slice(0, 128);
  expect(Math.max(...row) - Math.min(...row)).toBeGreaterThan(90);
  // Où que soit la lumière, un reflet reste sur la carte.
  for (let at = 0; at + 48 <= 128; at += 8) {
    expect(Math.max(...row.slice(at, at + 48)), `${at}`).toBeGreaterThan(150);
  }
  expect(Math.abs(row[0]! - row[127]!)).toBeLessThan(12);
});

it("montre plusieurs teintes à la fois, jamais une carte d'une seule couleur", () => {
  const colors = rainbow();
  // Le shader tire la carte vers ces couleurs : sombres, elles la ternissent.
  expect(Math.min(...colors)).toBeGreaterThan(120);
  for (let at = 0; at + 48 <= 128; at += 8) {
    const strongest = new Set(
      Array.from({ length: 48 }, (_, x) => {
        const rgb = [...colors.slice((at + x) * 3, (at + x) * 3 + 3)];
        return rgb.indexOf(Math.max(...rgb));
      }),
    );
    expect(strongest.size, `${at}`).toBe(3);
  }
});
