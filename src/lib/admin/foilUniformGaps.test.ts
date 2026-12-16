import { describe, expect, it } from "vitest";

import type { FoilMaterial } from "@/core/render/foil/types";

import { foilUniformGaps } from "./foilUniformGaps";

function material(
  fragment: string,
  extra: Partial<FoilMaterial> = {},
): FoilMaterial {
  return {
    graph: "g",
    keywords: [],
    fragment,
    textures: {},
    floats: {},
    colors: {},
    ...extra,
  };
}

function pack(materials: Record<string, FoilMaterial>) {
  return {
    id: "demo",
    assetBase: "/assets/demo/line",
    listMaterials: () => Object.keys(materials),
    material: (name: string) => materials[name] ?? null,
  };
}

const READS_CLOCK = "uniform float _Clock;\nvoid main() { x = _Clock; }";
const READS_SPEED = "uniform float _Speed;\nvoid main() { x = _Speed; }";

describe("foilUniformGaps", () => {
  it("donne une ligne par uniforme, avec les matériaux touchés", () => {
    const paths: string[] = [];
    const gaps = foilUniformGaps(
      [
        pack({
          a: material("a.frag"),
          b: material("a.frag"),
          c: material("a.frag", { timeFloats: ["_Clock"] }),
        }),
      ],
      (dataPack, fragment) => {
        paths.push(`${dataPack}:${fragment}`);
        return READS_CLOCK;
      },
    );
    expect(gaps).toEqual([
      {
        id: "demo-uniform-_Clock",
        section: "webgl-unset-uniform",
        detail: "demo: _Clock is read by a, b but nothing sets it (stays 0)",
      },
    ]);
    expect(paths[0]).toBe("demo/line:a.frag");
  });

  it("lit aussi le fragment de temps et saute les fragments non dumpés", () => {
    const gaps = foilUniformGaps(
      [
        pack({
          a: material("tilt.frag", { fragmentTime: "time.frag" }),
          b: material("absent.frag"),
        }),
      ],
      (_dataPack, fragment) =>
        ({ "tilt.frag": "void main() {}", "time.frag": READS_SPEED })[
          fragment
        ] ?? null,
    );
    expect(gaps.map((gap) => gap.id)).toEqual(["demo-uniform-_Speed"]);
  });
});
