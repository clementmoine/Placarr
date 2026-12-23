import { describe, expect, it } from "vitest";

import {
  CARTRIDGE_LABEL_CLIP_PATH,
  cartridgeLabelCrop,
  cartridgeShape,
  endLabelCrop,
  photoLabelCrop,
  traceCartridgeLabel,
} from "./cartridgeGeometry";

describe("cartridgeShape", () => {
  it("donne la forme de la plateforme, sinon une forme générique", () => {
    expect(cartridgeShape("ds")).toMatchObject({
      aspect: "0.996",
      isCard: true,
    });
    expect(cartridgeShape("gba").isCard).toBe(false);
    expect(cartridgeShape("inconnue")).toMatchObject({ aspect: "5 / 4" });
    expect(cartridgeShape(null)).toEqual(cartridgeShape("inconnue"));
  });

  it("garde les proportions mesurées des formats portrait", () => {
    // Carte PS Vita : portrait, sans connecteur apparent.
    expect(cartridgeShape("psvita")).toMatchObject({
      aspect: "0.71",
      isCard: true,
    });
    // Cartouche Atari 2600 : face portrait, étiquette presque bord à bord.
    const atari = cartridgeShape("atari2600");
    expect(Number(atari.aspect)).toBeLessThan(1);
    expect(atari.isCard).toBe(false);
    expect(atari.labelWindow.width).toBeGreaterThan(0.8);
  });

  it("dessine la cartouche Neo Geo AES en paysage, étiquette en haut au centre", () => {
    const { aspect, isCard, labelWindow: w } = cartridgeShape("neogeo");
    expect(aspect).toBe("1.344");
    expect(isCard).toBe(false);
    expect(w.left + w.width / 2).toBeCloseTo(0.5, 1);
    expect(w.top + w.height).toBeLessThan(0.5);
    // Photo entière sans cadre lu : celui des scans, marge comprise.
    const crop = photoLabelCrop(null, "neogeo");
    expect(crop.left).toBeGreaterThan(w.left);
    expect(crop.width).toBeLessThan(w.width);
  });

  it("replie le haut de l'étiquette Neo Geo sur le dessus sans déformer les scans à plat", () => {
    const { aspect, labelWindow: w, labelFold } = cartridgeShape("neogeo");
    expect(labelFold).toBeGreaterThan(0);
    // Un scan à plat (600 × 441) contient aussi la part repliée.
    const ratio = ((w.width * Number(aspect)) / w.height) * (1 - labelFold);
    expect(ratio).toBeCloseTo(600 / 441, 2);
    // De face, la tuile n'en montre que le reste ; ailleurs, toute l'étiquette.
    const image = {} as HTMLImageElement;
    expect(cartridgeLabelCrop(image, "label", "neogeo")).toEqual({
      left: 0,
      top: labelFold,
      width: 1,
      height: 1 - labelFold,
    });
    expect(cartridgeShape("nes").labelFold).toBe(0);
    expect(cartridgeLabelCrop(image, "label", "nes")).toEqual({
      left: 0,
      top: 0,
      width: 1,
      height: 1,
    });
  });

  it("place une fenêtre d'étiquette à l'intérieur de la face", () => {
    for (const key of [
      "ds",
      "3ds",
      "switch",
      "switch2",
      "gb",
      "gbc",
      "gba",
      "nes",
      "famicom",
      "snes",
      "snes-us",
      "n64",
      "megadrive",
      "mastersystem",
      "gamegear",
      "psvita",
      "atari2600",
      "neogeo",
      null,
    ]) {
      const { labelWindow: w } = cartridgeShape(key);
      expect(w.left).toBeGreaterThanOrEqual(0);
      expect(w.top).toBeGreaterThanOrEqual(0);
      expect(w.left + w.width).toBeLessThanOrEqual(1);
      expect(w.top + w.height).toBeLessThanOrEqual(1);
    }
  });
});

describe("photoLabelCrop", () => {
  it("garde le cadre lu dans la photo, sinon un cadre type", () => {
    const read = { left: 0.2, top: 0.1, width: 0.6, height: 0.7 };
    expect(photoLabelCrop(read)).toBe(read);
    expect(photoLabelCrop(null)).toEqual({
      left: 0.09,
      top: 0.045,
      width: 0.82,
      height: 0.84,
    });
  });

  it("conserve les marges sombres de Black Ops Declassified sur Vita", () => {
    const crop = photoLabelCrop(
      { left: 0.156, top: 0.09, width: 0.688, height: 0.756 },
      "psvita",
    );
    expect(crop.left).toBeCloseTo(0.105, 3);
    expect(crop.width).toBeCloseTo(0.79, 3);
    expect(crop.top).toBeCloseTo(0.09, 3);
    expect(crop.height).toBeCloseTo(0.756, 3);
  });

  it("conserve les bords détectés d'une étiquette Vita bien délimitée", () => {
    const read = { left: 0.11, top: 0.085, width: 0.775, height: 0.76 };
    const crop = photoLabelCrop(read, "psvita");
    expect(crop.left).toBeCloseTo(read.left, 3);
    expect(crop.width).toBeCloseTo(read.width, 3);
  });

  it("cadre la longue étiquette sur le côté droit d'une cartouche NES", () => {
    expect(photoLabelCrop(null, "nes")).toEqual({
      left: 0.405,
      top: 0.006,
      width: 0.506,
      height: 0.68,
    });
  });

  it("garde le bandeau sombre de Smurf tout en conservant les autres bords lus", () => {
    const crop = photoLabelCrop(
      { left: 0.059, top: 0.203, width: 0.859, height: 0.734 },
      "atari2600",
    );
    expect(crop.left).toBe(0.059);
    expect(crop.width).toBeCloseTo(0.859);
    expect(crop.top).toBe(0.065);
    expect(crop.top + crop.height).toBeCloseTo(0.937);
  });

  it("rejette les bords de coque d'un scan GBA sans perdre son haut d'étiquette", () => {
    const crop = photoLabelCrop(
      { left: 0, top: 0.212, width: 1, height: 0.671 },
      "gba",
    );
    expect(crop.left).toBe(0.125);
    expect(crop.width).toBe(0.75);
    expect(crop.top).toBe(0.212);
    expect(crop.top + crop.height).toBeCloseTo(0.883);
  });
});

describe("contour de l'étiquette", () => {
  it("le tracé canvas et le clip-path CSS suivent le même coin coupé", () => {
    const points: Array<[number, number]> = [];
    traceCartridgeLabel({
      moveTo: (x, y) => points.push([x, y]),
      lineTo: (x, y) => points.push([x, y]),
      quadraticCurveTo: (_cx, _cy, x, y) => points.push([x, y]),
      closePath: () => undefined,
    });
    expect(points).toContainEqual([0.075, 1]);
    expect(points).toContainEqual([0, 0.93]);
    expect(CARTRIDGE_LABEL_CLIP_PATH).toContain("7.5% 100%");
    expect(CARTRIDGE_LABEL_CLIP_PATH).toContain("0% 93%");
  });

  it("recadre la photo du dessus sur l'étiquette lue, sinon sur le cadre type", () => {
    const typical = { left: 0.075, top: 0.02, width: 0.85, height: 0.83 };
    // Mesures réelles sur des photos du dessus de cartouches Atari 2600.
    const red = { left: 0.0725, top: 0, width: 0.85, height: 0.83 };
    expect(endLabelCrop(red, typical)).toEqual(red);
    // Étiquette claire : la lecture file jusqu'au bord droit de la photo.
    const pale = { left: 0.0775, top: 0, width: 0.9225, height: 0.924 };
    expect(endLabelCrop(pale, typical)).toEqual(typical);
    // Étiquette noire sur coque noire : rien de lu.
    expect(endLabelCrop(null, typical)).toEqual(typical);
  });
});
