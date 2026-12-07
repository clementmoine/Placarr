import { describe, expect, it } from "vitest";

import { DHASH_GRID, dHashFromGrey } from "./dHash";

describe("dHashFromGrey", () => {
  const grid = (value: (col: number) => number, channels = 1) =>
    Array.from(
      { length: DHASH_GRID.width * DHASH_GRID.height * channels },
      (_, index) =>
        index % channels === 0
          ? value(Math.floor(index / channels) % DHASH_GRID.width)
          : 255,
    );

  it("sets a bit when a pixel is darker than its right neighbour", () => {
    expect(dHashFromGrey(grid((col) => col * 10))).toBe("1".repeat(64));
    expect(dHashFromGrey(grid((col) => 200 - col * 10))).toBe("0".repeat(64));
  });

  it("reads the grey channel of multi-channel pixels", () => {
    expect(
      dHashFromGrey(
        grid((col) => col * 10, 3),
        3,
      ),
    ).toBe("1".repeat(64));
  });
});
