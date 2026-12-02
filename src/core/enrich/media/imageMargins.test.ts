import { describe, expect, it } from "vitest";

import { contentBox, contentBoxFraction } from "./imageMargins";

/** Image RGBA `width`×`height` : fond `bg`, contenu `fg` dans `box`. */
function grid(
  width: number,
  height: number,
  bg: [number, number, number, number],
  box?: { left: number; top: number; width: number; height: number },
  fg: [number, number, number, number] = [200, 40, 40, 255],
) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const inside =
        box &&
        x >= box.left &&
        x < box.left + box.width &&
        y >= box.top &&
        y < box.top + box.height;
      data.set(inside ? fg : bg, (y * width + x) * 4);
    }
  }
  return { data, width, height };
}

describe("contentBox", () => {
  it("trouve la jaquette au milieu d'un carré transparent", () => {
    const pixels = grid(100, 100, [255, 255, 255, 0], {
      left: 22,
      top: 24,
      width: 55,
      height: 51,
    });
    expect(contentBox(pixels)).toEqual({
      left: 22,
      top: 24,
      width: 55,
      height: 51,
    });
    expect(contentBoxFraction(pixels)).toEqual({
      left: 0.22,
      top: 0.24,
      width: 0.55,
      height: 0.51,
    });
  });

  it("rogne aussi une marge blanche unie", () => {
    const pixels = grid(100, 100, [255, 255, 255, 255], {
      left: 10,
      top: 0,
      width: 80,
      height: 100,
    });
    expect(contentBox(pixels)).toMatchObject({ left: 10, width: 80 });
  });

  it("rien à rogner : image bord à bord, marge infime ou contenu trop petit", () => {
    expect(contentBox(grid(50, 50, [200, 40, 40, 255]))).toBeNull();
    expect(
      contentBox(
        grid(100, 100, [255, 255, 255, 0], {
          left: 1,
          top: 1,
          width: 98,
          height: 98,
        }),
      ),
    ).toBeNull();
    expect(
      contentBox(
        grid(100, 100, [255, 255, 255, 0], {
          left: 40,
          top: 40,
          width: 20,
          height: 20,
        }),
      ),
    ).toBeNull();
  });
});
