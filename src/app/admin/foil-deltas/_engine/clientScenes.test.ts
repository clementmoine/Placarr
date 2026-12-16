import { describe, expect, it } from "vitest";

import { restBasis } from "./clientScenes";

describe("restBasis", () => {
  it("tourne la face vers sa lumière, u à droite et v en haut", () => {
    const basis = restBasis([0, 0, -1, 0]);
    expect(basis.normal).toEqual([0, 0, -1]);
    expect(basis.tangent[0]).toBeCloseTo(1);
    expect(basis.bitangent[1]).toBeCloseTo(1);
  });

  it("garde une base orthonormée pour une carte à plat", () => {
    const { tangent, bitangent, normal } = restBasis([0, 1, 0, 0]);
    const dot = (a: readonly number[], b: readonly number[]) =>
      a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
    expect(dot(tangent, normal)).toBeCloseTo(0);
    expect(dot(bitangent, normal)).toBeCloseTo(0);
    expect(dot(tangent, bitangent)).toBeCloseTo(0);
  });
});
