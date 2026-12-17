import { describe, expect, it } from "vitest";

import {
  buildShaderPropsFile,
  readInlineSamplers,
  readTextureSettings,
} from "./shaderProps";

/** Arbre de types brut, tel qu'un bundle qui le porte le donne. */
const TREE = {
  m_ParsedForm: {
    m_Name: "Pack/Foil",
    m_PropInfo: {
      m_Props: [
        {
          m_Name: "_Etch",
          m_Type: 4,
          m_DefTexture: { m_DefaultName: "black" },
        },
        { m_Name: "_Cube", m_Type: 4, m_DefTexture: { m_DefaultName: "" } },
        {
          m_Name: "_Limit",
          m_Type: 3,
          "m_DefValue[0]": 0.699999988079071,
          "m_DefValue[1]": 0,
          "m_DefValue[2]": 1,
        },
        {
          m_Name: "_Light",
          m_Type: 1,
          "m_DefValue[0]": 0,
          "m_DefValue[1]": 0,
          "m_DefValue[2]": -1,
          "m_DefValue[3]": 0,
        },
      ],
    },
  },
};

/** Le même contenu, décodé par `unityfs-js` (bundle sans arbre de types). */
const OBJECT = {
  parsedForm: {
    name: "Pack/Foil",
    propInfo: {
      properties: [
        {
          name: "_Etch",
          type: "Texture",
          defaultTexture: { defaultName: "black" },
        },
        { name: "_Limit", type: "Range", defaultValue: [0.7, 0, 1, 0] },
        { name: "_Light", type: "Vector", defaultValue: [0, 0, -1, 0] },
      ],
    },
  },
};

describe("buildShaderPropsFile", () => {
  const expected = {
    version: 1,
    shaders: {
      "Pack/Foil": {
        source: "b.bundle, Shader Pack/Foil, m_ParsedForm.m_PropInfo",
        textures: { _Etch: "black" },
        floats: { _Limit: 0.7 },
        colors: { _Light: [0, 0, -1, 0] },
      },
    },
  };

  it("lit les deux formes d'un shader de la même façon", () => {
    expect(buildShaderPropsFile([TREE], "b.bundle")).toEqual(expected);
    expect(buildShaderPropsFile([OBJECT], "b.bundle")).toEqual(expected);
  });

  it("écarte les shaders non voulus ou illisibles", () => {
    expect(
      buildShaderPropsFile([TREE, {}], "b.bundle", () => false).shaders,
    ).toEqual({});
  });
});

describe("readTextureSettings", () => {
  it("lit wrap, filtre, mips et anisotropie dans les deux formes", () => {
    const read = { wrap: "repeat", filter: "point", mipmaps: true, aniso: 8 };
    expect(
      readTextureSettings({
        m_MipCount: 9,
        m_TextureSettings: {
          m_FilterMode: 0,
          m_Aniso: 8,
          m_WrapU: 0,
          m_WrapV: 0,
        },
      }),
    ).toEqual(read);
    expect(
      readTextureSettings({
        mipCount: 9,
        textureSettings: {
          filterMode: 0,
          anisotropicFiltering: 8,
          wrapMode: 0,
          wrapV: 0,
        },
      }),
    ).toEqual(read);
  });

  it("ne note l'axe vertical que s'il diffère", () => {
    expect(
      readTextureSettings({
        m_MipCount: 1,
        m_TextureSettings: {
          m_FilterMode: 1,
          m_Aniso: 1,
          m_WrapU: 0,
          m_WrapV: 1,
        },
      }),
    ).toEqual({
      wrap: "repeat",
      wrapV: "clamp",
      filter: "bilinear",
      mipmaps: false,
      aniso: 1,
    });
  });

  it("rend null plutôt qu'un réglage inventé", () => {
    expect(readTextureSettings({ m_MipCount: 1 })).toBeNull();
    expect(
      readTextureSettings({ mipCount: 1, textureSettings: { wrapU: 0 } }),
    ).toBeNull();
  });
});

describe("readInlineSamplers", () => {
  it("lit l'échantillonneur que le fragment impose, pas celui de la texture", () => {
    const metal = `
      a = _FrontTex.sample(SamplerState_Linear_Clamp_Aniso2, uv, level(l));
      b = _RainbowTexture.sample(SamplerState_Linear_Repeat, uv, level(0.0));
      c = _HoloMap.sample(sampler_HoloMap, uv, bias(b));
    `;
    expect(readInlineSamplers(metal)).toEqual({
      _FrontTex: { wrap: "clamp", filter: "bilinear" },
      _RainbowTexture: { wrap: "repeat", filter: "bilinear" },
    });
  });
});
