import { describe, expect, it } from "vitest";

import { artSurfaceStyle } from "./HoloCardImage";

describe("artSurfaceStyle", () => {
  it("garde les proportions du scan, sans plafond de hauteur", () => {
    // 59 x 86 dans un cadre 5:7 : plus haute que lui, donc rognée avec son masque.
    const style = artSurfaceStyle("contain", "590 / 860");
    expect(style).toMatchObject({ aspectRatio: "590 / 860", width: "100%" });
    expect(style.maxHeight).toBeUndefined();
    expect(style.height).toBeUndefined();
  });

  it("couvre tout le cadre en mode cover, même pour un scan plus large", () => {
    expect(artSurfaceStyle("cover", "1468 / 2048").minHeight).toBe("100%");
    expect(artSurfaceStyle("contain", "1468 / 2048").minHeight).toBeUndefined();
  });

  it("remplit le cadre tant que les proportions sont inconnues", () => {
    expect(artSurfaceStyle("contain", null)).toEqual({
      width: "100%",
      height: "100%",
    });
  });
});
