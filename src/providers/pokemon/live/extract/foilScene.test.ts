import { describe, expect, it } from "vitest";

import { parseFoilScene } from "@/core/render/foil/scene";

import { foilSceneFromCardQuad } from "./foilScene";

const QUAD = {
  mesh: "Card",
  uvRect: { u0: 0.142, u1: 0.858, v0: 0, v1: 1 },
  aspect: 0.7188,
  frontVertices: 24,
  residual: 0,
  source: "sharedassets1.assets",
  st: { scale: [0.716, 1], offset: [0.142, 0] },
} as const;

describe("foilSceneFromCardQuad", () => {
  it("écrit le rectangle du mesh avec le fichier et le mesh qui le portent", () => {
    const file = foilSceneFromCardQuad(QUAD);
    expect(file.mesh.uvRect).toEqual({
      value: QUAD.uvRect,
      source: "sharedassets1.assets, mesh Card",
    });
    // Ce que l'extraction écrit, le core le relit tel quel.
    expect(parseFoilScene(file)?.mesh.uvRect.value).toEqual(QUAD.uvRect);
  });

  it("n'écrit aucune valeur sans rectangle", () => {
    expect(foilSceneFromCardQuad(null).mesh.uvRect).toEqual({
      value: null,
      source: null,
    });
  });
});
