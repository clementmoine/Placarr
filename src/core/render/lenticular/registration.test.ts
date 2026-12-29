import { describe, expect, it } from "vitest";

import { registerPanels } from "./registration";

const PANEL = { width: 134, height: 96 };

/** Planche de deux images : même cadre, illustrations différentes. */
function sheet(shift: { x: number; y: number }, frame = true) {
  const width = 160;
  const height = 260;
  const rgba = new Uint8ClampedArray(width * height * 4).fill(240);
  const put = (x: number, y: number, value: number) => {
    const i = (y * width + x) * 4;
    rgba[i] = rgba[i + 1] = rgba[i + 2] = value;
  };
  const windows = [
    { x: 12, y: 15 },
    { x: 12, y: 140 },
  ];
  windows.forEach((origin, panel) => {
    const dx = panel ? shift.x : 0;
    const dy = panel ? shift.y : 0;
    for (let y = 0; y < PANEL.height; y += 1) {
      for (let x = 0; x < PANEL.width; x += 1) {
        // Illustration : un aplat et un disque, ailleurs sur chaque image.
        const disc =
          Math.hypot(x - (panel ? 88 : 46), y - (panel ? 40 : 52)) < 20;
        let value = disc ? 70 : 170;
        // Cadre commun : barres et chiffres du bas et du bord gauche.
        if (frame && (x < 20 || y > 74) && (x * 7 + y * 3) % 11 < 4) value = 20;
        put(origin.x + x + dx, origin.y + y + dy, value);
      }
    }
  });
  return { rgba, width, height, windows };
}

describe("registerPanels", () => {
  it.each([
    { x: 0, y: 0 },
    { x: 1, y: 3 },
    { x: -2, y: -1 },
  ])("retrouve le décalage du cadre commun ($x, $y)", (shift) => {
    const { rgba, width, height, windows } = sheet(shift);
    const [first, second] = registerPanels(rgba, width, height, windows, PANEL);
    expect(first).toEqual({ x: 0, y: 0 });
    expect(second!.x).toBeCloseTo(shift.x, 0);
    expect(second!.y).toBeCloseTo(shift.y, 0);
  });

  it("ne bouge rien quand les images n'ont pas de cadre commun", () => {
    const { rgba, width, height, windows } = sheet({ x: 0, y: 0 }, false);
    expect(registerPanels(rgba, width, height, windows, PANEL)[1]).toEqual({
      x: 0,
      y: 0,
    });
  });
});
