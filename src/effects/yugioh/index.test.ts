import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { HOUSE_FOIL_SOURCE } from "@/core/render/foil/foilSource";
import {
  type FoilMetaFileReader,
  installFoilMetaFileReader,
  resetFoilMetaCache,
} from "@/lib/foilMetaLoad";

import { yugiohEffectPack as pack } from ".";

const nothing = { value: null, source: null };
const FILES: Record<string, unknown> = {
  "yugioh/foil/manifest.json": {
    version: 1,
    materials: {
      ShineStyle: {
        graph: "Shader Graphs/ShineStyle3D",
        keywords: [],
        fragment: "ShineStyle3D.frag",
        textures: {},
        floats: {},
        colors: {},
      },
    },
  },
  "yugioh/foil/samples.json": {
    samples: [{ imageUrl: "/a.webp", maskUrl: "/m.webp", label: "A" }],
  },
  "yugioh/foil/scene.json": {
    version: 1,
    mesh: { uvRect: nothing, size: nothing },
    pose: { rest: nothing },
    camera: { distance: nothing, fovDeg: nothing },
    propertyBlock: {},
    globals: {},
  },
  "yugioh/foil/shaderProps.json": {
    version: 1,
    shaders: {
      "Shader Graphs/ShineStyle3D": {
        source: "jeu.unity3d",
        floats: {},
        colors: {},
        textures: {},
        states: [],
      },
    },
  },
};

describe("pack Yu-Gi-Oh!", () => {
  const g = globalThis as { __PLACARR_FOIL_META_READER__?: FoilMetaFileReader };
  const original = g.__PLACARR_FOIL_META_READER__;
  let files: Record<string, unknown>;
  beforeEach(() => {
    files = structuredClone(FILES);
    resetFoilMetaCache();
    installFoilMetaFileReader(
      <T>(key: string, fallback: T): T => (files[key] as T) ?? fallback,
    );
  });
  afterEach(() => {
    if (original) installFoilMetaFileReader(original);
    resetFoilMetaCache();
  });

  it("montre les finitions du jeu avec leurs exemples", () => {
    expect(pack.listMaterials?.()).toEqual(["ShineStyle"]);
    expect(pack.material("ShineStyle")).toMatchObject({ webgl: true });
    expect(pack.material("ShineStyle")).toBe(pack.material("ShineStyle"));
    expect(pack.playroomArtsForMaterial?.("ShineStyle")).toHaveLength(1);
    expect(pack.playroomArtsForMaterial?.("autre")).toEqual([]);
  });

  it("n'en montre aucune tant que la Sync ne les a pas écrites", () => {
    files = {};
    expect(pack.listMaterials?.()).toEqual([]);
    expect(pack.material("ShineStyle")).toBeNull();
  });

  it("attend la scène avant de rendre", () => {
    delete files["yugioh/foil/scene.json"];
    expect(pack.material("ShineStyle")).toBeNull();
  });

  it("ne relie aucune rareté imprimée à une finition du jeu", () => {
    for (const finish of ["holo", "Starlight Rare"]) {
      expect(pack.resolveMaterialForPrint?.(finish, null) ?? null).toBeNull();
    }
  });

  it("nomme la source de chaque rendu", () => {
    const source = (backend: "webgl" | "css") =>
      pack.foilSource?.("ShineStyle", { backend } as never);
    expect(source("webgl")?.name).toBe("Yu-Gi-Oh! Master Duel");
    expect(source("css")).toBe(HOUSE_FOIL_SOURCE);
  });
});
