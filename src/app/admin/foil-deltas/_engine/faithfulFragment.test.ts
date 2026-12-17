import { describe, expect, it } from "vitest";

import type { FoilMaterial } from "@/core/render/foil/types";

import {
  clientSceneRecipe,
  linearMaterial,
  normalizedTextureName,
  type SceneDump,
} from "./clientScenes";
import {
  adaptMetalFragment,
  declaredSamplers,
  inlineUnboundSamplers,
  mipCountUniform,
} from "./faithfulFragment";
import { baseLevelUniform, finestCubeLevel } from "@/lib/unity/cubeLevels";
import { restoreArraySamples } from "@/lib/unity/webglAdapt";

/** Un fragment traduit de Metal, réduit à ce que l'adaptation touche. */
const TRANSLATED = `#version 300 es
precision highp float;
precision highp int;
struct FGlobals_Type
{
    vec4 _TimeParameters;
    vec3 _WorldSpaceCameraPos;
};
struct UnityPerMaterial_Type
{
    float _UseFront;
};
uniform FGlobals_Type FGlobals;
uniform UnityPerMaterial_Type UnityPerMaterial;
uniform samplerCube _Env;
uniform sampler2D _FrontTex;
uniform sampler2D _CharaTex;
uniform sampler2DArray _FrameTex;
in vec4 INTERP0;
in vec3 INTERP1;
in vec3 INTERP2;
out vec4 fragColor;
void main() {
    vec4 a = texture(_FrontTex, INTERP0.xy);
    uint m = _FrontTex.get_num_mip_levels();
    vec4 c = texture(_CharaTex, INTERP0.xy);
    vec4 f = texture(_FrameTex, a.xy);
    vec3 e = textureLod(_Env, INTERP2, 4.0).yzx;
    vec3 g = textureLod(_Env, INTERP2, 5.0).yzx;
    vec3 v = FGlobals._WorldSpaceCameraPos - INTERP1;
    fragColor = a * UnityPerMaterial._UseFront + c + f + vec4(e + g + v, FGlobals._TimeParameters.x);
}
`;

const VARYINGS = {
  INTERP0: "uv",
  INTERP1: "worldPosition",
  INTERP2: "worldNormal",
} as const;

describe("restoreArraySamples", () => {
  it("remet la tranche et le niveau lus dans la source Metal", () => {
    const metal = `
    texture2d_array<float, access::sample > _FrameTex [[ texture(13) ]] ,
    u_xlat7 = _FrameTex.sample(SamplerState_Linear_Clamp, u_xlat7.xy, round(u_xlat7.z), level(u_xlat70));
    u_xlat8 = _FrameTex.sample(SamplerState_Linear_Clamp, u_xlat8.xy, round(u_xlat8.z));`;
    const glsl = `
    u_xlat7 = texture(_FrameTex, u_xlat7.xy);
    u_xlat8 = texture(_FrameTex, u_xlat8.xy);`;
    const restored = restoreArraySamples(glsl, metal);
    expect(restored).toContain(
      "u_xlat7 = textureLod(_FrameTex, vec3(u_xlat7.xy, round(u_xlat7.z)), u_xlat70);",
    );
    expect(restored).toContain(
      "u_xlat8 = texture(_FrameTex, vec3(u_xlat8.xy, round(u_xlat8.z)));",
    );
  });

  it("ne touche pas une texture simple", () => {
    const glsl = "x = texture(_FrontTex, uv);";
    expect(restoreArraySamples(glsl, "texture2d<float> _FrontTex [[")).toBe(
      glsl,
    );
  });
});

describe("adaptMetalFragment", () => {
  const adapted = adaptMetalFragment(TRANSLATED, VARYINGS);

  it("donne à chaque interpolateur la grandeur que le vertex y met", () => {
    expect(adapted).toContain("vec4 INTERP0 = vec4(vs_INTERP0);");
    expect(adapted).toContain("vec3 INTERP1 = vs_TEXCOORD4.xyz;");
    expect(adapted).toContain("vec3 INTERP2 = vs_WORLD_NORMAL;");
  });

  it("aplatit les blocs d'uniformes sans renommer le temps", () => {
    expect(adapted).toContain("uniform vec4 _TimeParameters;");
    expect(adapted).toContain("uniform float _UseFront;");
    expect(adapted).not.toContain("FGlobals.");
  });

  it("garde tableau et cubemap, et fait du nombre de mips une entrée", () => {
    const samplers = declaredSamplers(adapted);
    expect(samplers.get("_FrameTex")).toBe("sampler2DArray");
    expect(samplers.get("_Env")).toBe("samplerCube");
    expect(adapted).toContain(`uniform float ${mipCountUniform("_FrontTex")};`);
    expect(adapted).toContain(`uint(${mipCountUniform("_FrontTex")})`);
    // GLSL réserve le double tiret bas.
    expect(mipCountUniform("_FrontTex")).not.toContain("__");
  });

  it("compte les niveaux d'un cubemap depuis le premier niveau livré", () => {
    expect(adapted).toContain(`(4.0) - ${baseLevelUniform("_Env")}`);
    expect(finestCubeLevel(adapted, "_Env")).toBe(4);
  });
});

describe("inlineUnboundSamplers", () => {
  const adapted = adaptMetalFragment(TRANSLATED, VARYINGS);

  it("remplace une texture non liée par sa constante et libère son unité", () => {
    const { source, inlined } = inlineUnboundSamplers(
      adapted,
      new Set(["_FrontTex", "_FrameTex", "_Env"]),
      [0, 0, 0, 0],
    );
    expect(inlined).toEqual(["_CharaTex"]);
    expect(declaredSamplers(source).has("_CharaTex")).toBe(false);
    expect(source).toContain("vec4 c = vec4(0.0000, 0.0000, 0.0000, 0.0000);");
    expect(source).toContain("texture(_FrontTex,");
  });

  it("retire aussi les entrées de mip et de niveau d'une texture non liée", () => {
    const { source } = inlineUnboundSamplers(adapted, new Set(), [0, 0, 0, 0]);
    expect(source).not.toContain(mipCountUniform("_FrontTex"));
    expect(source).not.toContain(baseLevelUniform("_Env"));
    expect(source).toContain("uint m = 1u;");
    expect(declaredSamplers(source).size).toBe(0);
  });
});

describe("linearMaterial", () => {
  const packId = "dbs-fw";
  const recipe = clientSceneRecipe(packId)!;
  const dump = {
    textureSrgb: { holomap: false, holorainbow: true },
  } as unknown as SceneDump;
  const material: FoilMaterial = {
    graph: "g",
    keywords: [],
    fragment: "f.frag",
    textures: {
      _HoloMap: { file: "client-holomap.webp" },
      _RainbowTexture: { file: "client-holorainbow.webp" },
      _FrontTex: { role: "front" },
      _Unknown: { file: "client-inconnue.webp" },
    },
    floats: {},
    colors: {},
  };

  it("normalise un nom Unity comme le pack nomme ses fichiers", () => {
    expect(normalizedTextureName("HoloMap_main2")).toBe("holomap-main2");
    expect(normalizedTextureName("ef_mask02_CF")).toBe("ef-mask02-cf");
  });

  it("pose le drapeau lu dans le client, et laisse l'inconnu tel quel", () => {
    const linear = linearMaterial(recipe, dump, material);
    expect(linear.linearOutput).toBe(true);
    expect(linear.textures._HoloMap!.srgb).toBe(false);
    expect(linear.textures._RainbowTexture!.srgb).toBe(true);
    expect(linear.textures._FrontTex!.srgb).toBe(true);
    expect(linear.textures._Unknown!.srgb).toBeUndefined();
  });
});
