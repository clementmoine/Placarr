/** Le pack rend le matériau que le client livre, sans valeur à lui. */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { parseShaderDefaults } from "@/core/render/foil/shaderDefaults";
import { readJsonFile } from "@/lib/fs/jsonFile";
import { foilPackDir } from "@/lib/packPaths";
import { declaredCubes, finestCubeLevel } from "@/lib/unity/cubeLevels";
import { FOIL_META_KEYS, resetFoilMetaCache } from "@/lib/foilMetaLoad";

import {
  dbsFwCatalogueFacePath,
  type CardMaterialsFile,
} from "./cardMaterials";

import { dbsFwEffectPack } from "./index";

const ZERO = ["ARTWORK_ON", "EFFECTS_LAYER_COUNT_ZERO", "_ALPHATEST_ON"];

const FILE: CardMaterialsFile = {
  version: 1,
  source: "test",
  shader: "Frost/Card",
  materials: [
    {
      keywords: ZERO,
      floats: { _FoilType: 2, _HoloFoilEnabled: 1, _UseMainTex: 0 },
      colors: {},
      textures: {
        _FrontTex: { role: "front" },
        _HoloMap: { file: "client-energy-holo-map.webp" },
        _FoilMask: { card: "mask-foil.webp" },
        _HoloMask: { card: "mask.webp" },
      },
    },
    { keywords: ZERO, floats: {}, colors: {}, textures: {} },
    {
      keywords: ["ARTWORK_ON", "EFFECTS_LAYER_COUNT_THREE", "_ALPHATEST_ON"],
      floats: {},
      colors: { _EffectsLayer1Color: [3, 1, 4, 0.5] },
      textures: {
        _EffectsLayer1Tex: { file: "client-uv-shine.webp" },
        _EffectsLayer1Motion: { card: "mask-ef-01.webp" },
        _EffectsLayer2Tex: null,
        _EffectsLayer2Motion: { card: "mask-ef-02.webp" },
        _EffectsLayer3Tex: { file: "client-ef-ocian.webp" },
      },
    },
  ],
  cards: {
    "st01/004-p1": { material: 0 },
    "fb02/036": { material: 1, effects: 2 },
    "fs09/03": { material: 1 },
  },
  library: {},
};

const PROPS = {
  version: 1,
  shaders: {
    "Frost/Card": {
      source: "bundle, Shader Frost/Card",
      textures: { _FoilMask: "black", _HoloMask: "white" },
      floats: { _RainbowScale: 1 },
      colors: {},
      samplers: {
        _EffectsLayer1Motion: { wrap: "clamp", filter: "bilinear" },
        _EffectsLayer1Tex: { wrap: "repeat", filter: "bilinear" },
      },
    },
  },
};

const g = globalThis as typeof globalThis & {
  __PLACARR_FOIL_META__?: Record<string, unknown>;
};

function print(printKey: string, finish = "foil") {
  return dbsFwEffectPack.resolveMaterialForPrint(finish, null, { printKey });
}

beforeEach(() => {
  resetFoilMetaCache();
  g.__PLACARR_FOIL_META__ = {
    [FOIL_META_KEYS.fusionWorldMaterials]: FILE,
    [FOIL_META_KEYS.fusionWorldShaderProps]: PROPS,
    [FOIL_META_KEYS.fusionWorldTextureFlags]: {
      "client-energy-holo-map.webp": {
        srgb: false,
        wrap: "repeat",
        mipmaps: true,
        source: "bundle, Texture2D Energy_holo_map",
      },
    },
  };
});
afterEach(() => resetFoilMetaCache());

describe("matériau d'un tirage", () => {
  it("reprend mots-clés, flottants et textures de la carte", () => {
    const material = print("dbsfw:st01-004-p1")!;
    expect(material.keywords).toEqual(ZERO);
    expect(material.floats).toMatchObject({ _FoilType: 2, _UseMainTex: 0 });
    expect(material.textures._HoloMap).toMatchObject({
      file: "client-energy-holo-map.webp",
      srgb: false,
      mipmaps: true,
    });
    expect(material.textures._HoloMap).not.toHaveProperty("source");
    // Plaques brutes de la carte : ni inversion, ni réécriture de canaux.
    expect(material.textures._HoloMask?.file).toBe(
      "/assets/dragonball/fw/cards/en/st01/004-p1/mask.webp",
    );
    expect(material.shaderDefaults?.textures._FoilMask).toBe("black");
  });

  it("pose le texte après le holo et le cadre en deux tranches", () => {
    const material = print("dbsfw:st01-004-p1")!;
    expect(material.textures._Frame2Tex?.role).toBe("ink");
    expect(material.textures._CharaTex).toBeUndefined();
    expect(
      material.textures._FrameTex?.arrayLayers?.map((layer) => layer.role),
    ).toEqual(["frame", undefined, "frameTop"]);
  });

  it("calcule en espace linéaire", () => {
    const material = print("dbsfw:st01-004-p1")!;
    expect(material.linearOutput).toBe(true);
    expect(material.textures._FrontTex?.srgb).toBe(true);
  });

  it("prend la version à effets quand la sobre n'a ni foil ni holo", () => {
    const material = print("dbsfw:fb02-036")!;
    expect(material.fragment).toContain("EFFECTS_LAYER_COUNT_THREE");
    expect(material.colors._EffectsLayer1Color).toEqual([3, 1, 4, 0.5]);
    const motifs = material.textures._EffectsLayersTex!.arrayLayers!;
    const motions = material.textures._EffectsLayersMotion!.arrayLayers!;
    expect(motifs.map((layer) => layer.file)).toEqual([
      "client-uv-shine.webp",
      undefined,
      "client-ef-ocian.webp",
    ]);
    expect(motifs[0]?.wrap).toBe("repeat");
    expect(motions[0]).toMatchObject({
      file: "/assets/dragonball/fw/cards/en/fb02/036/mask-ef-01.webp",
      wrap: "clamp",
    });
    // Motif non extrait : la couche ne dessine rien, mouvement compris.
    expect(motions[1]).toEqual({});
    // Mouvement que le client ne lie pas : défaut de la propriété.
    expect(motions[2]?.unity).toBe("_EffectsLayer3Motion");
  });

  it("n'invente rien pour une carte sans foil ou non relevée", () => {
    expect(print("dbsfw:fs09-03")).toBeNull();
    expect(print("dbsfw:fb99-001")).toBeNull();
    expect(print("dbsfw:st01-004-p1", "normal")).toBeNull();
    g.__PLACARR_FOIL_META__ = { [FOIL_META_KEYS.fusionWorldMaterials]: {} };
    expect(print("dbsfw:st01-004-p1")).toBeNull();
  });
});

describe("dbsFwCatalogueFacePath", () => {
  it.each([
    ["dbsfw:st01-004-p1", "st01/004-p1"],
    ["dbsfw:fs02-15-para-1an", "fs02/15-para-1an"],
    ["lorcana:1-1", null],
    [null, null],
  ] as const)("%s → %s", (key, face) => {
    expect(dbsFwCatalogueFacePath(key)).toBe(face);
  });
});

const FOIL_DIR = foilPackDir("dragonball/fw");
const SHADERS = path.join(FOIL_DIR, "shaders");
it.skipIf(!existsSync(SHADERS))(
  "le reflet d'environnement que lit un fragment est dans le kit",
  () => {
    const defaults = parseShaderDefaults(
      readJsonFile(path.join(FOIL_DIR, "shaderProps.json")),
      "Frost/Card",
    );
    for (const file of readdirSync(SHADERS)) {
      const source = readFileSync(path.join(SHADERS, file), "utf8");
      if (!file.startsWith("FrostCard")) continue;
      const cubes = declaredCubes(source);
      expect(cubes.length, file).toBeGreaterThan(0);
      for (const cube of cubes) {
        const entry = defaults?.cubemaps?.[cube];
        expect(entry?.source, file).toContain("Cubemap");
        const data = readFileSync(path.join(FOIL_DIR, "textures", entry!.file));
        // Le premier niveau livré n'est pas plus flou que le plus fin lu.
        expect(data.readUInt32LE(4), file).toBeLessThanOrEqual(
          finestCubeLevel(source, cube),
        );
      }
    }
  },
);
