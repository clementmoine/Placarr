import { describe, expect, it } from "vitest";

import { meshUvTransform, parseFoilScene } from "./scene";

const RECT = { u0: 0.14, v0: 0, u1: 0.86, v1: 1 };

describe("parseFoilScene", () => {
  it("garde le rectangle d'UV et sa preuve", () => {
    const scene = parseFoilScene({
      version: 1,
      mesh: { uvRect: { value: RECT, source: "sharedassets1.assets, mesh X" } },
    });
    expect(scene?.mesh.uvRect).toEqual({
      value: RECT,
      source: "sharedassets1.assets, mesh X",
    });
  });

  it("laisse à null une valeur absente, sans en inventer", () => {
    expect(parseFoilScene({ version: 1 })?.mesh.uvRect).toEqual({
      value: null,
      source: null,
    });
    expect(
      parseFoilScene({ mesh: { uvRect: { value: null, source: null } } })?.mesh
        .uvRect.value,
    ).toBeNull();
  });

  it("refuse un rectangle illisible ou vide plutôt que de le corriger", () => {
    for (const value of [
      { u0: 0.5, v0: 0, u1: 0.5, v1: 1 },
      { u0: "a", v0: 0, u1: 1, v1: 1 },
      { u0: 0, v0: 0, u1: 1 },
    ]) {
      expect(
        parseFoilScene({ mesh: { uvRect: { value, source: "x" } } })?.mesh
          .uvRect.value,
      ).toBeNull();
    }
  });

  it("rend null pour un fichier absent", () => {
    expect(parseFoilScene(null)).toBeNull();
    expect(parseFoilScene("scene")).toBeNull();
  });
});

describe("meshUvTransform", () => {
  it("vaut l'identité sans scène ou sans rectangle attesté", () => {
    expect(meshUvTransform(undefined)).toEqual([0, 0, 1, 1]);
    expect(meshUvTransform(parseFoilScene({ version: 1 }))).toEqual([
      0, 0, 1, 1,
    ]);
  });

  it("porte le quad sur le rectangle du mesh (décalage, étendue)", () => {
    const scene = parseFoilScene({
      mesh: { uvRect: { value: RECT, source: "x" } },
    });
    const [ox, oy, sx, sy] = meshUvTransform(scene);
    expect([ox, oy, sy]).toEqual([0.14, 0, 1]);
    expect(sx).toBeCloseTo(0.72, 10);
  });
});
