import { describe, expect, it } from "vitest";

import { MASK_FRAME } from "@/providers/shared/cardFoilMask/foilMask";

import {
  CARD_FRAMES,
  drawFoil,
  frameOf,
  NAME_BAND,
  nameOn,
} from "./cardFrames";

const at = (mask: Uint8Array, x: number, y: number) =>
  mask[y * MASK_FRAME.width + x];

describe("cadre d'une carte", () => {
  it("suit l'image affichée, pas l'âge de la série", () => {
    const old = { kind: "effect", date: "2003-03-30" };
    expect(frameOf({ ...old, template: true })).toBe("standard");
    expect(frameOf({ ...old, template: false })).toBe("former");
    expect(
      frameOf({ kind: "effect", date: "2010-08-17", template: false }),
    ).toBe("standard");
  });

  it("reconnaît Pendule et Lien", () => {
    const scan = { date: null, template: false };
    expect(frameOf({ ...scan, kind: "effect_pendulum" })).toBe("pendulum");
    expect(frameOf({ ...scan, kind: "link" })).toBe("link");
  });

  it("ne devine ni un scan sans date, ni une carte inconnue", () => {
    expect(frameOf({ kind: "effect", date: null, template: false })).toBeNull();
    expect(
      frameOf({ kind: null, date: "2020-01-01", template: true }),
    ).toBeNull();
    expect(
      frameOf({ kind: "skill", date: "2020-01-01", template: true }),
    ).toBeNull();
  });
});

describe("masque dessiné", () => {
  it("fait briller l'illustration seule", () => {
    const mask = drawFoil("standard", { lit: ["art"] }, null);
    expect(mask).toHaveLength(MASK_FRAME.width * MASK_FRAME.height);
    expect(at(mask, 300, 360)).toBe(255);
    // Boîte de texte, bandeau du nom, filet de l'illustration.
    expect([at(mask, 300, 700), at(mask, 200, 63), at(mask, 67, 360)]).toEqual([
      0, 0, 0,
    ]);
  });

  it("allume autant d'étoiles que la carte en a, du bon côté", () => {
    const centers = (from: number, step: number) =>
      Array.from({ length: 12 }, (_, i) => Math.round(from + i * step));
    const lit = (mask: Uint8Array, xs: number[]) =>
      xs.filter((x) => at(mask, x, 119) === 255).length;
    const level = drawFoil("standard", { lit: ["levels"] }, { count: 4 });
    expect(lit(level, centers(522, -38.7))).toBe(4);
    expect(at(level, 80, 119)).toBe(0);
    const rank = drawFoil(
      "standard",
      { lit: ["levels"] },
      { count: 4, fromLeft: true },
    );
    expect(at(rank, 80, 119)).toBe(255);
    expect(at(rank, 522, 119)).toBe(0);
    // Magie, Piège : pas d'étoile, donc rien.
    expect(drawFoil("standard", { lit: ["levels"] }, null)).toEqual(
      new Uint8Array(MASK_FRAME.width * MASK_FRAME.height),
    );
  });

  it("garde mats le texte et les flèches Lien", () => {
    const mask = drawFoil(
      "link",
      { lit: ["surface"], matte: ["lore", "linkArrows"] },
      null,
    );
    expect([at(mask, 5, 5), at(mask, 300, 360)]).toEqual([255, 255]);
    expect([at(mask, 300, 700), at(mask, 60, 140)]).toEqual([0, 0]);
    // Le coin opposé de la flèche est déjà l'illustration.
    expect(at(mask, 100, 180)).toBe(255);
  });

  it("place les échelles sur un Pendule seulement", () => {
    const lit = ["scales"] as const;
    expect(at(drawFoil("pendulum", { lit }, null), 60, 550)).toBe(255);
    expect(at(drawFoil("standard", { lit }, null), 60, 550)).toBe(0);
  });

  it("déclare chaque cadre dans les limites du masque", () => {
    for (const frame of Object.values(CARD_FRAMES)) {
      const [left, top, right, bottom] = frame.art;
      expect(left).toBeGreaterThan(0);
      expect(top).toBeGreaterThan(0);
      expect(right).toBeLessThan(MASK_FRAME.width);
      expect(bottom).toBeLessThan(MASK_FRAME.height);
    }
  });
});

describe("nom détouré", () => {
  const [left, top, right, bottom] = NAME_BAND;
  const size = (right - left) * (bottom - top);
  /** Bandeau uni, avec `ink` sur sa part gauche. */
  const band = (paper: number[], ink: number[], share: number) =>
    Uint8Array.from({ length: size * 3 }, (_, i) => {
      const x = Math.floor(i / 3) % (right - left);
      return (x < (right - left) * share ? ink : paper)[i % 3]!;
    });

  it("lit un nom noir, ou blanc selon la sorte de carte", () => {
    const orange = [190, 90, 50];
    const black = nameOn(band(orange, [8, 8, 8], 0.2), "effect")!;
    expect([black[0], black[right - left - 1]]).toEqual([255, 0]);
    const white = nameOn(band([20, 140, 120], [250, 250, 250], 0.2), "spell")!;
    expect([white[0], white[right - left - 1]]).toEqual([255, 0]);
  });

  it("refuse un bandeau sans nom ou tout encré", () => {
    expect(nameOn(band([190, 90, 50], [8, 8, 8], 0), "effect")).toBeNull();
    expect(nameOn(band([190, 90, 50], [8, 8, 8], 0.9), "effect")).toBeNull();
  });
});
