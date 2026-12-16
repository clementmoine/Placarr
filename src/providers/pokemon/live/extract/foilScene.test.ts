import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { parseFoilScene } from "@/core/render/foil/scene";

import {
  buildFoilScene,
  FOIL_SCENE_FILE,
  syncFoilSceneFile,
} from "./foilScene";

const QUAD = {
  mesh: "Card",
  uvRect: { u0: 0.142, u1: 0.858, v0: 0, v1: 1 },
  source: "sharedassets1.assets",
} as const;

const CLIENT = {
  propertyBlock: {
    _Limit: { value: 0.7, source: "Client.dll, Props::Default" },
    _PerCard: { value: null, source: null },
  },
  globals: {
    _Clock: {
      value: { speed: 1, wrap: 800 },
      source: "Client.dll, Clock::Update",
    },
  },
};

describe("buildFoilScene", () => {
  it("écrit le rectangle du mesh avec le fichier et le mesh qui le portent", () => {
    const file = buildFoilScene({ quad: QUAD, client: null });
    expect(file.mesh.uvRect).toEqual({
      value: QUAD.uvRect,
      source: "sharedassets1.assets, mesh Card",
    });
    // Ce que l'extraction écrit, le core le relit tel quel.
    expect(parseFoilScene(file)?.mesh.uvRect.value).toEqual(QUAD.uvRect);
  });

  it("écrit le bloc et les globaux lus, que le core relit tels quels", () => {
    const file = buildFoilScene({ quad: QUAD, client: CLIENT });
    const scene = parseFoilScene(file);
    expect(scene?.propertyBlock).toEqual(CLIENT.propertyBlock);
    expect(scene?.globals).toEqual(CLIENT.globals);
  });

  it("n'écrit aucune valeur sans source", () => {
    expect(buildFoilScene({ quad: null, client: null })).toMatchObject({
      mesh: { uvRect: { value: null, source: null } },
      propertyBlock: {},
      globals: {},
    });
  });

  it("garde ce qui était attesté quand le client n'est pas lu", () => {
    const before = buildFoilScene({ quad: QUAD, client: CLIENT });
    expect(buildFoilScene({ quad: null, client: null }, before)).toEqual(
      before,
    );
  });
});

describe("syncFoilSceneFile", () => {
  it("sans client posé, écrit le mesh seul et ne perd rien ensuite", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "foil-scene-"));
    try {
      const foilDir = path.join(root, "foil");
      const stagingDir = path.join(root, "staging");
      mkdirSync(stagingDir);
      const first = await syncFoilSceneFile({
        foilDir,
        stagingDir,
        quad: QUAD,
      });
      const again = await syncFoilSceneFile({
        foilDir,
        stagingDir,
        quad: null,
      });
      expect(again).toEqual(first);
      expect(
        JSON.parse(readFileSync(path.join(foilDir, FOIL_SCENE_FILE), "utf8")),
      ).toEqual(first);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
