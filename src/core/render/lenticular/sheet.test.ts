import { existsSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { registerPanels } from "./registration";
import { faceLayout, measureLenticularSheet } from "./sheet";

/** Quatre grilles différentes, sur de vraies planches quand elles sont là. */
const SCANS = path.join(
  process.cwd(),
  "data/naruto/kayou/cards/en/smritiheavenscrolls1",
);
const SHEETS = [
  { card: "nrss.hr.002", cols: 2, rows: 2, profile: "2x2-heaven-scroll" },
  { card: "nrss.hr.005", cols: 2, rows: 3, profile: "2x3-heaven-scroll" },
  { card: "nrss.hr.003", cols: 1, rows: 3, profile: null },
  { card: "nrss.hr.008", cols: 1, rows: 2, profile: null },
].map((entry) => ({
  ...entry,
  file: path.join(SCANS, entry.card, "art.narutopia.webp"),
}));

const BOX = { w: 880, h: 630 };

describe("measureLenticularSheet", () => {
  it("garde la grille quand l'image est illisible", () => {
    const sheet = measureLenticularSheet(
      null,
      { w: 320, h: 450 },
      { cols: 1, rows: 2 },
    );
    expect(sheet.crops).toBeNull();
    expect(faceLayout(sheet, 1, BOX.w, BOX.h)).not.toBeNull();
  });

  it.skipIf(!existsSync(SCANS)).each(SHEETS)(
    "superpose le cadre de toutes les images ($card)",
    async ({ file, cols, rows, profile }) => {
      const sharp = (await import("sharp")).default;
      const { data, info } = await sharp(file)
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      const pixels = {
        data: new Uint8ClampedArray(data),
        width: info.width,
        height: info.height,
      };
      const natural = { w: info.width, h: info.height };
      const sheet = measureLenticularSheet(
        pixels,
        natural,
        { cols, rows },
        profile,
      );
      const layouts = sheet.crops!.map((_, index) =>
        faceLayout(sheet, index, BOX.w, BOX.h)!,
      );
      const scale = layouts[0]!.width / info.width;
      const left = registerPanels(
        pixels.data,
        info.width,
        info.height,
        layouts.map((layout) => ({
          x: -layout.left / scale,
          y: -layout.top / scale,
        })),
        { width: BOX.w / scale, height: BOX.h / scale },
      );
      // Moins d'un pixel de planche : le cadre ne se dédouble plus.
      for (const shift of left) {
        expect(Math.abs(shift.x)).toBeLessThan(0.75);
        expect(Math.abs(shift.y)).toBeLessThan(0.75);
      }
    },
  );
});
