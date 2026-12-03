import { describe, expect, it } from "vitest";

import {
  CARTRIDGE_LABEL_CLIP_PATH,
  cartridgeShape,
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
      "snes",
      "n64",
      "megadrive",
      "mastersystem",
      "gamegear",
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
});
