import { describe, expect, it } from "vitest";

import { lorcanaCatalogueCssGaps, lorcanaWebStemGaps } from "./foilGapMaps";

describe("foilGapMaps", () => {
  it("lorcanaCatalogueCssGaps", () => {
    expect(
      lorcanaCatalogueCssGaps({
        finishes: ["Silver", "Kaleidoscope"],
        varnishes: ["HighGloss", "MysteryCoat"],
        isFinishFallbackOnly: (f) => f === "Kaleidoscope",
        isVarnishFallbackOnly: (v) => v === "MysteryCoat",
      }),
    ).toEqual({
      finishes: ["Kaleidoscope"],
      varnishes: ["MysteryCoat"],
    });
  });

  it("lorcanaWebStemGaps skips chrome", () => {
    expect(
      lorcanaWebStemGaps({ unlistedStems: ["frame", "menu", "newfoil"] }),
    ).toEqual(["newfoil"]);
  });
});
