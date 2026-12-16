import { describe, expect, it } from "vitest";

import { squarePlacement } from "./cardCrop";

describe("squarePlacement", () => {
  it("replace la carte recadrée dans sa texture carrée", () => {
    const placed = squarePlacement(
      { u0: 0.14, v0: 0, u1: 0.86, v1: 1 },
      720,
      1000,
    );
    expect(placed).toEqual({
      size: 1000,
      x: 140,
      y: 0,
      width: 720,
      height: 1000,
    });
  });
});
