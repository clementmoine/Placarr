import { describe, expect, it } from "vitest";

import { isCardShader } from "@/lib/unity/lorcanaShader";

describe("isCardShader", () => {
  it("garde un shader compilé au repos et incliné, quel que soit son nom", () => {
    expect(
      isCardShader({
        name: "Shader Graphs/SatinShatteredGlass",
        keywordNames: ["_SCROLLMODE_TIME", "_SCROLLMODE_TILT", "_X"],
      }),
    ).toBe(true);
  });

  it("écarte un shader sans les deux variantes, même au nom attendu", () => {
    expect(
      isCardShader({
        name: "Shader Graphs/CardFoilPreview",
        keywordNames: ["_SCROLLMODE_TIME"],
      }),
    ).toBe(false);
    expect(isCardShader({ name: "UI/HoloButton", keywordNames: [] })).toBe(
      false,
    );
    expect(isCardShader({ name: "Sprites/Foil" })).toBe(false);
  });
});
