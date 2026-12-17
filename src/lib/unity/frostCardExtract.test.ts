import { describe, expect, it } from "vitest";

import { extractFrostCardVariantFiles } from "@/lib/unity/frostCardExtract";

/** Table de segments d'un blob Metal : nombre, puis (début, longueur, 0). */
function blobOf(sources: string[]): Uint8Array {
  const segments = sources.map((source) => Buffer.from(`${source}\0`));
  const table = Buffer.alloc(4 + segments.length * 12);
  table.writeUInt32LE(segments.length, 0);
  let at = table.length;
  segments.forEach((segment, i) => {
    table.writeUInt32LE(at, 4 + i * 12);
    table.writeUInt32LE(segment.length, 8 + i * 12);
    at += segment.length;
  });
  return new Uint8Array(Buffer.concat([table, ...segments]));
}

const VERTEX = `#include <metal_stdlib>
vertex Mtl_VertexOut xlatMtlMain(
    Mtl_VertexIn input [[ stage_in ]])
{
    Mtl_VertexOut output;
    output.INTERP1.xyz = input.POSITION0.xyz;
    output.INTERP2.xyz = input.NORMAL0.xyz;
    return output;
}
`;

const FRAGMENT = `#include <metal_stdlib>
struct Mtl_FragmentIn
{
    float3 INTERP1 [[ user(INTERP1) ]] ;
    float3 INTERP2 [[ user(INTERP2) ]] ;
};
struct Mtl_FragmentOut
{
    float4 SV_TARGET0 [[ color(0) ]];
};
fragment Mtl_FragmentOut xlatMtlMain(
    Mtl_FragmentIn input [[ stage_in ]])
{
    Mtl_FragmentOut output;
    output.SV_TARGET0 = float4(input.INTERP1.xyz + input.INTERP2.xyz, 1.0);
    return output;
}
`;

describe("extractFrostCardVariantFiles", () => {
  it("lie position et normale d'après le vertex du même blob", () => {
    const [file] = extractFrostCardVariantFiles(blobOf([FRAGMENT, VERTEX]));
    expect(file?.glsl).toContain("vec3 INTERP1 = vs_TEXCOORD4.xyz;");
    expect(file?.glsl).toContain("vec3 INTERP2 = vs_WORLD_NORMAL;");
  });
});
