import { describe, expect, it } from "vitest";

import {
  defaultTexture,
  parseShaderDefaults,
  slotFallback,
  UNATTESTED_TEXTURE,
} from "./shaderDefaults";

const FILE = {
  version: 1,
  shaders: {
    "Pack/Foil": {
      source: "bundle, Shader Pack/Foil, m_PropInfo",
      textures: { _Etch: "black", _Art: "gray", _Plate: "" },
      floats: { _Speed: 0.5, _Bad: "x" },
      colors: { _Tint: [1, 1, 1, 0], _Short: [1] },
    },
    "Pack/SansPreuve": { textures: { _Etch: "white" } },
  },
};

describe("parseShaderDefaults", () => {
  it("garde les défauts du shader et leur preuve, écarte l'illisible", () => {
    expect(parseShaderDefaults(FILE, "Pack/Foil")).toEqual({
      source: "bundle, Shader Pack/Foil, m_PropInfo",
      textures: { _Etch: "black", _Art: "gray" },
      floats: { _Speed: 0.5 },
      colors: { _Tint: [1, 1, 1, 0] },
    });
  });

  it("rend null sans fichier, sans shader ou sans preuve", () => {
    expect(parseShaderDefaults(null, "Pack/Foil")).toBeNull();
    expect(parseShaderDefaults(FILE, "Pack/Autre")).toBeNull();
    expect(parseShaderDefaults(FILE, "Pack/SansPreuve")).toBeNull();
  });
});

describe("defaultTexture", () => {
  const defaults = parseShaderDefaults(FILE, "Pack/Foil");

  it("donne la texture intégrée d'Unity que le shader nomme", () => {
    expect(defaultTexture(defaults, "_Etch")).toEqual({
      rgba: [0, 0, 0, 255],
      srgb: true,
    });
    expect(defaultTexture(defaults, "_Art")?.rgba).toEqual([
      128, 128, 128, 255,
    ]);
  });

  it("rend null pour un slot que le shader ne déclare pas", () => {
    expect(defaultTexture(defaults, "_Sampler5705")).toBeNull();
    expect(defaultTexture(null, "_Etch")).toBeNull();
  });
});

describe("slotFallback", () => {
  const material = {
    textures: { _Etch: { role: "varnishMask" }, _Front: { role: "front" } },
    shaderDefaults: {
      source: "x",
      textures: { _Etch: "black", _Front: "white" },
      floats: {},
      colors: {},
    },
  } as const;

  it("une plaque que la carte n'a pas prend le défaut du shader", () => {
    expect(slotFallback(material, "_Etch").rgba).toEqual([0, 0, 0, 255]);
  });

  it("un calque de face sans fichier reste transparent", () => {
    expect(slotFallback(material, "_Front")).toBe(UNATTESTED_TEXTURE);
  });

  it("sans défaut attesté, un slot vide ne dessine rien", () => {
    expect(slotFallback(material, "_Autre")).toBe(UNATTESTED_TEXTURE);
    expect(slotFallback({ ...material, shaderDefaults: null }, "_Etch")).toBe(
      UNATTESTED_TEXTURE,
    );
  });
});
