import { describe, expect, it } from "vitest";

import {
  CARTRIDGE_CANVAS_REACH,
  cartridgeCanvasBox,
} from "./physicalPerspective";

/** Demi-étendue projetée d'un pavé tourné (lacet, tangage), perspective comprise. */
function projectedReach(size: [number, number, number], focal: number) {
  const [w, h, d] = size;
  let x = 0;
  let y = 0;
  for (let yaw = 0; yaw < 360; yaw += 3) {
    for (let pitch = -32; pitch <= 32; pitch += 4) {
      const a = (yaw * Math.PI) / 180;
      const p = (pitch * Math.PI) / 180;
      for (const sx of [-1, 1])
        for (const sy of [-1, 1])
          for (const sz of [-1, 1]) {
            const X0 = (sx * w) / 2;
            const Y0 = (sy * h) / 2;
            const Z0 = (sz * d) / 2;
            const X = X0 * Math.cos(a) + Z0 * Math.sin(a);
            const Z1 = -X0 * Math.sin(a) + Z0 * Math.cos(a);
            const Y = Y0 * Math.cos(p) - Z1 * Math.sin(p);
            const Z = Y0 * Math.sin(p) + Z1 * Math.cos(p);
            const k = focal / (focal - Z);
            x = Math.max(x, Math.abs(X * k));
            y = Math.max(y, Math.abs(Y * k));
          }
    }
  }
  return { x, y };
}

describe("cartridgeCanvasBox", () => {
  it("is a square centred on the face, sized on its longer side", () => {
    const portrait = cartridgeCanvasBox(0.836);
    expect(portrait.height).toBe(CARTRIDGE_CANVAS_REACH);
    expect(portrait.width * 0.836).toBeCloseTo(portrait.height);
    const landscape = cartridgeCanvasBox(1.746);
    expect(landscape.width).toBeCloseTo(CARTRIDGE_CANVAS_REACH);
    expect(landscape.face.y).toBeCloseTo(1 / landscape.height);
  });

  // Mesures des coques (mm) : Atari 2600, NES, SNES, GBA, DS.
  it.each([
    [100, 121, 27],
    [120, 134, 24],
    [135, 81, 20],
    [57, 33, 8],
    [33, 35, 4],
  ] as [number, number, number][])(
    "never clips a %i × %i × %i shell at any allowed angle",
    (w, h, d) => {
      const box = cartridgeCanvasBox(w / h);
      const reach = projectedReach([w, h, d], 4 * w);
      expect(reach.x).toBeLessThanOrEqual((box.width * w) / 2);
      expect(reach.y).toBeLessThanOrEqual((box.height * h) / 2);
    },
  );
});
