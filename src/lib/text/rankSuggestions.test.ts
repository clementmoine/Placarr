import { describe, expect, it } from "vitest";

import { findFuzzySuggestions, rankSuggestions } from "./rankSuggestions";

describe("findFuzzySuggestions", () => {
  it("finds a named candidate in a local catalogue despite a typo", () => {
    const product = { code: "sv8", name: "Coffret Pikachu" };
    const other = { code: "sv6", name: "Booster Lugia" };

    expect(
      findFuzzySuggestions(
        [other, product],
        "Coffrt Pikachu",
        (row) => row.name,
      ),
    ).toEqual([product]);
    expect(
      findFuzzySuggestions([other, product], "Pi", (row) => row.name),
    ).toEqual([]);
  });
  it("folds Latin accents while retaining Japanese voicing", () => {
    expect(
      findFuzzySuggestions(["Pokémon"], "Pokemon", (title) => title),
    ).toEqual(["Pokémon"]);
    expect(
      findFuzzySuggestions(["カカカ", "ガガガ"], "ｶﾞｶﾞｶﾞ", (title) => title),
    ).toEqual(["ガガガ"]);
  });
});

describe("rankSuggestions", () => {
  it("brings a near match to the top without dropping other suggestions", () => {
    expect(
      rankSuggestions(["Galaxian", "River Raid II", "River Raid"], "Rivr Raid"),
    ).toEqual(["River Raid", "River Raid II", "Galaxian"]);
  });

  it("puts the exact title ahead of a similarly named sequel", () => {
    expect(rankSuggestions(["Defender II", "Defender"], " defender ")).toEqual([
      "Defender",
      "Defender II",
    ]);
  });

  it("matches apostrophe variants and canonically equivalent Unicode", () => {
    expect(
      rankSuggestions(["Autre titre", "L’Été"], "L'E\u0301te\u0301"),
    ).toEqual(["L’Été", "Autre titre"]);
  });

  it("preserves the source order when the query is empty or has no match", () => {
    const suggestions = ["Galaxian", "River Raid"];

    expect(rankSuggestions(suggestions, "")).toEqual(suggestions);
    expect(rankSuggestions(suggestions, "zzzzz")).toEqual(suggestions);
  });
});
