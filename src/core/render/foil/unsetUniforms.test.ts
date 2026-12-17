import { describe, expect, it } from "vitest";

import { parseFoilScene } from "./scene";
import { unsetFragmentUniforms } from "./unsetUniforms";

const SOURCE = `#version 300 es
uniform 	vec4 _Time;
uniform 	vec3 _WorldSpaceCameraPos;
uniform 	vec4 hlslcc_mtx4x4unity_WorldToObject[4];
uniform 	vec4 _Plate_ST;
uniform 	float _Brightness;
uniform 	float _FoilClock;
uniform 	float _Forgotten;
uniform 	vec3 _Tint;
uniform 	mediump float _DeclaredOnly;
UNITY_LOCATION(0) uniform mediump sampler2D _Plate;
void main() {
  x = _Time.y * _FoilClock * _Forgotten * _Brightness;
  y = _Tint * _WorldSpaceCameraPos * texture(_Plate, uv * _Plate_ST.xy);
  z = hlslcc_mtx4x4unity_WorldToObject[1];
}`;

describe("unsetFragmentUniforms", () => {
  it("nomme les uniformes lus que ni le matériau ni le moteur ne posent", () => {
    expect(
      unsetFragmentUniforms(SOURCE, {
        floats: { _Brightness: 1 },
        colors: {},
        scene: parseFoilScene({
          globals: {
            _FoilClock: { value: { speed: 1, wrap: 800 }, source: "x" },
          },
        }),
      }),
    ).toEqual(["_Forgotten", "_Tint"]);
  });

  it("compte le bloc de propriétés attesté, pas une valeur non trouvée", () => {
    expect(
      unsetFragmentUniforms(SOURCE, {
        floats: { _Brightness: 1 },
        colors: {},
        scene: parseFoilScene({
          propertyBlock: {
            _Tint: { value: [1, 1, 1, 1], source: "x" },
            _Forgotten: { value: null, source: null },
          },
          globals: { _FoilClock: { value: null, source: null } },
        }),
      }),
    ).toEqual(["_FoilClock", "_Forgotten"]);
  });

  it("signale un global de temps que le pack ne déclare pas", () => {
    expect(
      unsetFragmentUniforms(SOURCE, {
        floats: { _Brightness: 1, _Forgotten: 0 },
        colors: { _Tint: [1, 1, 1, 1] },
      }),
    ).toEqual(["_FoilClock"]);
  });
});
