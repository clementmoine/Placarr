import { describe, expect, it } from "vitest";

import { pokemonMaskLayouts } from "./maskLayouts";

describe("pokemonMaskLayouts", () => {
  it("rend les cadres de la série, par clé de catalogue ou de client", () => {
    const window = [46, 80, 555, 392];
    for (const key of ["pokemon:sm3.5-28", "pokemon:smp-SM04", "sm4_en_030"]) {
      expect(pokemonMaskLayouts(key)[0]?.layout.window).toEqual(window);
    }
    expect(pokemonMaskLayouts("pokemon:dp7-100").length).toBeGreaterThan(1);
    // Boustiflor de Rouge Feu Vert Feuille : reverse au décor seul brillant.
    expect(
      pokemonMaskLayouts("pokemon:ex6-51").map(({ layout }) => layout.window),
    ).toContainEqual([43, 77, 555, 385]);
    expect(pokemonMaskLayouts("pokemon:inconnu-1")).toEqual([]);
  });
});
