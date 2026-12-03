import { describe, expect, it } from "vitest";

import { alignmentNamesWithBaseTitles } from "./gameEditionVariant";

describe("alignmentNamesWithBaseTitles", () => {
  it("ajoute le titre de base de chaque nom, sans doublon", () => {
    expect(
      alignmentNamesWithBaseTitles("Monopoly - Editions Classique Et Monde", [
        "monopoly - editions classique et monde",
        "Mario Kart DS",
      ]),
    ).toEqual([
      "Monopoly - Editions Classique Et Monde",
      "Monopoly",
      "Mario Kart DS",
    ]);
  });
});
