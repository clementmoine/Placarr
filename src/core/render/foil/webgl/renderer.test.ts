import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  alignFragmentVaryings,
  encodeLinearFoilOutput,
  foilCosTime,
  foilSinTime,
  matrixColumns,
  restoreOpaqueFoilOutput,
  ROLE_TEXTURE_FALLBACK,
  UNBOUND_TEXTURE_FALLBACK,
} from "./renderer";

describe("UNBOUND_TEXTURE_FALLBACK", () => {
  it("reste transparent (α=0) — pas noir opaque qui arme les couches CC", () => {
    expect(UNBOUND_TEXTURE_FALLBACK).toEqual([0, 0, 0, 0]);
  });
});

describe("ROLE_TEXTURE_FALLBACK", () => {
  it("CardEtch / varnishMask unbound is Unity white (foil multiply identity)", () => {
    /*
      Every Live HoloFoil frag samples `_CardEtch` and multiplies foil by
      something like `shine*0.35 + etch*etch`. Unity's unbound etch is the
      builtin white texture. Opaque black zeroed the etch term → foil ×
      ~0.35×shine only (Stamped gold went dark green; same crush on AceFoil,
      Rainbow, SunPillar, …).
    */
    expect(ROLE_TEXTURE_FALLBACK.varnishMask).toEqual([255, 255, 255, 255]);
  });

  it("second varnish / cold-foil unbound stays off (opaque black)", () => {
    expect(ROLE_TEXTURE_FALLBACK.secondVarnishMask).toEqual([0, 0, 0, 255]);
  });

  it("foilMask unbound stays white (full plate) — never transparent", () => {
    // Transparent would drop foil; white is the honest "mask unknown → full".
    expect(ROLE_TEXTURE_FALLBACK.foilMask).toEqual([255, 255, 255, 255]);
  });

  it("holoMask unbound stays white (Unity null = full rainbow)", () => {
    expect(ROLE_TEXTURE_FALLBACK.holoMask).toEqual([255, 255, 255, 255]);
  });

  it("illustration, frame and text stay transparent when the file is missing", () => {
    expect(ROLE_TEXTURE_FALLBACK.front).toEqual([0, 0, 0, 0]);
    expect(ROLE_TEXTURE_FALLBACK.middle).toEqual([0, 0, 0, 0]);
    expect(ROLE_TEXTURE_FALLBACK.frame).toEqual([0, 0, 0, 0]);
    expect(ROLE_TEXTURE_FALLBACK.ink).toEqual([0, 0, 0, 0]);
  });
});

describe("foilCosTime", () => {
  it("suit la formule Unity (cos t/8, t/4, t/2, t)", () => {
    const t = Math.PI / 3;
    const [a, b, c, d] = foilCosTime(t);
    expect(a).toBeCloseTo(Math.cos(t / 8));
    expect(b).toBeCloseTo(Math.cos(t / 4));
    expect(c).toBeCloseTo(Math.cos(t / 2));
    expect(d).toBeCloseTo(Math.cos(t));
  });
});

describe("foilSinTime", () => {
  it("suit la formule Unity (sin t/8, t/4, t/2, t)", () => {
    const t = Math.PI / 3;
    const [a, b, c, d] = foilSinTime(t);
    expect(a).toBeCloseTo(Math.sin(t / 8));
    expect(b).toBeCloseTo(Math.sin(t / 4));
    expect(c).toBeCloseTo(Math.sin(t / 2));
    expect(d).toBeCloseTo(Math.sin(t));
  });

  it("avec CosTime, max(|sin|,|cos|) sur .yz ne tombe jamais sous √2/2", () => {
    // Frost divides by that max — SinTime=0 left |cos| free to cross 0.
    for (let i = 0; i < 64; i++) {
      const t = (i / 64) * Math.PI * 8;
      const sin = foilSinTime(t);
      const cos = foilCosTime(t);
      for (const k of [1, 2] as const) {
        expect(Math.max(Math.abs(sin[k]), Math.abs(cos[k]))).toBeGreaterThan(
          0.7,
        );
      }
    }
  });
});

describe("alignFragmentVaryings", () => {
  it("réduit FlatSilver/SvUltra TEXCOORD0 vec4 → vec2 (lien VS partagé)", () => {
    const source = `in highp  vec4 vs_TEXCOORD0;
in highp  vec3 vs_NORMAL0;
in highp  vec4 vs_TEXCOORD4;
u_xlat0.xy = vs_TEXCOORD0.xy;`;
    const patched = alignFragmentVaryings(source);
    expect(patched).toContain("in highp vec2 vs_TEXCOORD0;");
    expect(patched).not.toMatch(/in\s+highp\s+vec4\s+vs_TEXCOORD0/);
    expect(patched).toContain("in highp  vec3 vs_NORMAL0;");
  });

  it("laisse intact un frag déjà en vec2", () => {
    const source = "in highp vec2 vs_TEXCOORD0;";
    expect(alignFragmentVaryings(source)).toBe(source);
  });
});

describe("restoreOpaqueFoilOutput", () => {
  it("garde la couverture prémultipliée qu'un fragment calcule", () => {
    // α = couverture × 255 (arrondi d'UI) × 1/255 : la silhouette de la carte,
    // pas un encodage à défaire.
    const source = `
    u_xlat1.w = u_xlat16_1.y * u_xlat1.x;
    u_xlat0.w = 0.00392156886;
    u_xlat1.xyz = vs_INTERP2.xyz;
    u_xlat0 = u_xlat0 * u_xlat1;
    SV_TARGET0.xyz = u_xlat0.www * u_xlat0.xyz;
    SV_TARGET0.w = u_xlat0.w;
    return;
}`;
    expect(restoreOpaqueFoilOutput(source)).toBe(source);
  });

  it("laisse intact un fragment déjà opaque", () => {
    const source = "SV_TARGET0 = vec4(1.0);";
    expect(restoreOpaqueFoilOutput(source)).toBe(source);
  });

  it("forces opaque α when FlatSilver/SvUltra hardcode SV_Target0.w = 0", () => {
    const source = `
    SV_Target0.xyz = u_xlat0.xyz;
    SV_Target0.w = 0.0;
    return;
}`;
    const patched = restoreOpaqueFoilOutput(source);
    expect(patched).toContain("SV_Target0.w = 1.0;");
    expect(patched).not.toMatch(/SV_Target0\.w\s*=\s*0(?:\.0)?\s*;/);
  });
});

describe("UV du mesh", () => {
  const source = readFileSync(
    path.join(process.cwd(), "src/core/render/foil/webgl/renderer.ts"),
    "utf8",
  );

  it("le vertex émet les UV du mesh déclarés par la scène du matériau", () => {
    expect(source).toContain("uniform vec4 u_MeshUv;");
    expect(source).toContain("u_MeshUv.xy + uv * u_MeshUv.zw");
    expect(source).toContain("meshUvTransform(material.scene)");
  });

  it("ne réécrit plus les UV d'un fragment", () => {
    // ADR-053 : les UV viennent du mesh, pas d'une correction de source par
    // finish. Le renderer n'a donc plus à citer le varying d'UV d'un fragment
    // suivi d'un facteur d'échelle.
    expect(source).not.toMatch(/vs_TEXCOORD0\\?\.xy/);
    expect(source).not.toContain("aspectCorrect");
  });
});

describe("encodeLinearFoilOutput", () => {
  const source = `#version 300 es
precision highp float;
layout(location = 0) out mediump vec4 SV_Target0;
void main()
{
    SV_Target0 = vec4(0.5);
    return;
}`;

  it("enveloppe main et encode la sortie linéaire en sRGB", () => {
    const patched = encodeLinearFoilOutput(source);
    expect(patched).toContain("void foil_linear_main()");
    // Un seul vrai main — le wrapper.
    expect(patched.match(/void main\(\)/g)).toHaveLength(1);
    expect(patched).toContain("foil_linear_main();");
    // La courbe sRGB exacte, sur la variable de sortie du fragment.
    expect(patched).toContain("SV_Target0.xyz = mix(");
    expect(patched).toContain("1.055 * pow(lin, vec3(1.0 / 2.4)) - 0.055");
    // L'alpha (couverture) reste linéaire.
    expect(patched).not.toContain("SV_Target0.w =");
  });

  it("reste un no-op sans déclaration de sortie reconnue", () => {
    const bare = "void main() { }";
    expect(encodeLinearFoilOutput(bare)).toBe(bare);
  });
});

describe("matrixColumns", () => {
  const identity = [
    [1, 0, 0, 0],
    [0, 1, 0, 0],
    [0, 0, 1, 0],
    [0, 0, 0, 1],
  ];

  it("remplit les 4 colonnes depuis l'unique uniform actif name[0] (size 4)", () => {
    // GL n'expose qu'une entrée pour tout le tableau vec4[4] : n'écrire que
    // la colonne 0 laissait WorldToObject aux 3/4 nul → normalize(0) → NaN.
    expect(matrixColumns(identity, 0, 4)).toEqual([
      1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1,
    ]);
  });

  it("couvre un déclarant partiel name[2] (size 2)", () => {
    expect(matrixColumns(identity, 2, 2)).toEqual([0, 0, 1, 0, 0, 0, 0, 1]);
  });

  it("borne les colonnes hors matrice à zéro", () => {
    expect(matrixColumns(identity, 3, 2)).toEqual([0, 0, 0, 1, 0, 0, 0, 0]);
  });

  it("écrit la matrice de la pose, pas l'identité", () => {
    const tipped = [
      [0, 1, 0, 0],
      [-1, 0, 0, 0],
      [0, 0, 1, 0],
      [0, 0, 0, 1],
    ];
    expect(matrixColumns(tipped, 0, 2)).toEqual([0, 1, 0, 0, -1, 0, 0, 0]);
  });
});
