import { describe, expect, it } from "vitest";

import { readSharedTextureFlags } from "./shaderBundleData";

describe("readSharedTextureFlags", () => {
  it("range les réglages d'import avec leur preuve", () => {
    const flags = readSharedTextureFlags(
      [
        {
          m_Name: "T_Stars",
          m_ColorSpace: 1,
          m_MipCount: 9,
          m_TextureSettings: {
            m_FilterMode: 0,
            m_Aniso: 1,
            m_WrapU: 0,
            m_WrapV: 1,
          },
        },
        { m_Name: "T_Sans_Reglage", m_ColorSpace: 0 },
        { m_ColorSpace: 1 },
      ],
      "shadersbundle",
    );
    expect(flags).toEqual({
      T_Stars: {
        srgb: true,
        wrap: "repeat",
        wrapV: "clamp",
        filter: "point",
        mipmaps: true,
        aniso: 1,
        source: "shadersbundle, Texture2D T_Stars",
      },
      // Rien d'inventé : sans réglage lisible, seul le drapeau reste.
      T_Sans_Reglage: {
        srgb: false,
        source: "shadersbundle, Texture2D T_Sans_Reglage",
      },
    });
  });
});
