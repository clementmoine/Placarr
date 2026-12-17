import { describe, expect, it } from "vitest";

import type { FoilShaderDefaults } from "@/core/render/foil/shaderDefaults";
import type {
  ClientMaterial,
  ClientTextureRef,
} from "@/lib/unity/clientMaterials";

import { buildCardMaterials, pickCardMaterials } from "./cardMaterials";
import { SHARED_PLATE_BUNDLES, sharedPlateFile } from "./foilTextures";

const DEFAULTS: FoilShaderDefaults = {
  source: "x",
  textures: {},
  floats: { _FoilType: 0, _UseMainTex: 1, _RainbowScale: 1 },
  colors: { _EffectsLayer1Color: [1, 1, 1, 0] },
};

function texture(name: string, bundle: string): ClientTextureRef {
  return {
    name,
    bundle,
    kind: "2d",
    srgb: true,
    width: 8,
    height: 8,
    mips: 4,
    wrap: "repeat",
    format: 10,
  };
}

function material(
  extra: Partial<ClientMaterial> & { layers?: string } = {},
): ClientMaterial {
  const { layers = "ZERO", ...rest } = extra;
  return {
    name: "Card",
    keywords: ["ARTWORK_ON", `EFFECTS_LAYER_COUNT_${layers}`, "_ALPHATEST_ON"],
    floats: {},
    colors: {},
    textures: {},
    ...rest,
  };
}

const CARD = "packdata_assets_card_series_fb01_fb01-007_para.bundle";
const LIBRARY = { file: SHARED_PLATE_BUNDLES.materials, materials: [] };

describe("buildCardMaterials", () => {
  it("garde tout ce qui diffère du shader, et dit où est chaque texture", () => {
    const file = buildCardMaterials(
      [
        {
          file: CARD,
          materials: [
            material({
              floats: {
                _FoilType: 2,
                _UseMainTex: 1,
                _RainbowScale: 0.30000001192092896,
                _Metallic: 1,
              },
              colors: { _EffectsLayer1Color: [3, 1, 4, 0.5] },
              textures: {
                _FrontTex: texture("FB01-007_PARA_Front", CARD),
                _FoilMask: texture("FB01-007_PARA_Foil_En", CARD),
                _HoloMap: texture("HoloMap", SHARED_PLATE_BUNDLES.materials),
                _EffectsLayer1Tex: texture("inconnue", CARD),
                _Texture2DAsset_1: texture("CardHologram", "x.bundle"),
              },
            }),
          ],
        },
      ],
      LIBRARY,
      DEFAULTS,
    );
    expect(file.cards).toEqual({ "fb01/007-p1": { material: 0 } });
    expect(file.materials[0]).toEqual({
      keywords: ["ARTWORK_ON", "EFFECTS_LAYER_COUNT_ZERO", "_ALPHATEST_ON"],
      // `_Metallic` : reste d'un autre shader, que celui-ci ne déclare pas.
      floats: { _FoilType: 2, _RainbowScale: 0.3 },
      colors: { _EffectsLayer1Color: [3, 1, 4, 0.5] },
      textures: {
        _FrontTex: { role: "front" },
        _FoilMask: { card: "mask-foil.webp" },
        _HoloMap: { file: "client-card-materials-holomap.webp" },
        _EffectsLayer1Tex: null,
      },
    });
  });

  it("range une fois un matériau commun, et prend le recto d'une carte double", () => {
    const front = "packdata_assets_card_series_fb02_fb02-036_front.bundle";
    const back = "packdata_assets_card_series_fb02_fb02-036_back.bundle";
    const file = buildCardMaterials(
      [
        { file: CARD, materials: [material()] },
        { file: back, materials: [material({ floats: { _FoilType: 3 } })] },
        {
          file: front,
          materials: [material(), material({ layers: "FIVE" })],
        },
      ],
      LIBRARY,
      DEFAULTS,
    );
    expect(file.materials).toHaveLength(2);
    expect(file.cards["fb02/036"]).toEqual({ material: 0, effects: 1 });
  });
});

describe("pickCardMaterials", () => {
  it("écarte la vignette de terrain et préfère les plaques anglaises", () => {
    const ja = material({
      textures: { _Frame2Tex: texture("FB01-007_Text_Ja", CARD) },
    });
    const en = material({
      textures: { _Frame2Tex: texture("FB01-007_Text_En", CARD) },
    });
    const field = material({ name: "CardField" });
    expect(pickCardMaterials([field, ja, en])).toEqual({
      still: en,
      effects: null,
    });
    expect(pickCardMaterials([field]).still).toBeNull();
  });
});

describe("sharedPlateFile", () => {
  it("distingue deux textures de même nom dans deux bundles", () => {
    expect(sharedPlateFile("HoloMap", SHARED_PLATE_BUNDLES.shader)).toBe(
      "client-holomap.webp",
    );
    expect(sharedPlateFile("HoloMap", SHARED_PLATE_BUNDLES.materials)).toBe(
      "client-card-materials-holomap.webp",
    );
    expect(sharedPlateFile("uv_shine", SHARED_PLATE_BUNDLES.premiumtex)).toBe(
      "client-uv-shine.webp",
    );
  });
});
