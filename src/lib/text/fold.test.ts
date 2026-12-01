import { describe, expect, it } from "vitest";

import { foldDiacritics, searchableText } from "./fold";

describe("foldDiacritics", () => {
  it("retire les accents sans toucher au reste", () => {
    expect(foldDiacritics("Pokémon Écarlate — Noël")).toBe(
      "Pokemon Ecarlate — Noel",
    );
  });
});

describe("searchableText", () => {
  it("donne la forme de recherche", () => {
    expect(searchableText("  Hôtel Giant: DS!  ")).toBe("hotel giant ds");
  });
});

describe("foldMarks", () => {
  it("retire aussi les marques non latines", async () => {
    const { foldMarks } = await import("./fold");
    expect(foldMarks("Pokémon が")).toBe("Pokemon か");
    expect(foldDiacritics("が")).toBe("が");
  });
});
