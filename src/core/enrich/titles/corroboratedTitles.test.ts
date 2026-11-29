import { describe, expect, it } from "vitest";

import { corroboratedExtendedTitles } from "@/core/enrich/titles/corroboratedTitles";

describe("corroboratedExtendedTitles", () => {
  it("accepte le titre complet que deux sources indépendantes donnent (Alexandra Ledermann 2)", () => {
    expect(
      corroboratedExtendedTitles("Alexandra Ledermann 2", [
        {
          providerId: "a",
          title: "Alexandra Ledermann 2 : Mon Aventure au Haras",
        },
        {
          providerId: "b",
          title: "Alexandra Ledermann 2 - Mon Aventure Au Haras",
        },
        { providerId: "c", title: "Horsez" },
      ]),
    ).toEqual(["Alexandra Ledermann 2 : Mon Aventure au Haras"]);
  });

  it("refuse un titre qu'une seule source donne", () => {
    expect(
      corroboratedExtendedTitles("Alexandra Ledermann 2", [
        {
          providerId: "a",
          title: "Alexandra Ledermann 2 : Mon Aventure au Haras",
        },
        { providerId: "c", title: "Horsez" },
      ]),
    ).toEqual([]);
  });

  it("refuse quand les sources proposent des sous-titres différents (Pokémon)", () => {
    expect(
      corroboratedExtendedTitles("Pokémon", [
        { providerId: "a", title: "Pokémon Mystery Dungeon" },
        { providerId: "b", title: "Pokémon: Mystery Dungeon" },
        { providerId: "c", title: "Pokémon Ranger" },
      ]),
    ).toEqual([]);
  });

  it("ne compte pas deux fois la même source", () => {
    expect(
      corroboratedExtendedTitles("Alexandra Ledermann 2", [
        { providerId: "a", title: "Alexandra Ledermann 2 : Mon Aventure" },
        { providerId: "a", title: "Alexandra Ledermann 2 - Mon Aventure" },
      ]),
    ).toEqual([]);
  });

  it("ignore un titre qui ne commence pas par le nom demandé", () => {
    expect(
      corroboratedExtendedTitles("Ledermann 2", [
        { providerId: "a", title: "Alexandra Ledermann 2 : Mon Aventure" },
        { providerId: "b", title: "Alexandra Ledermann 2 - Mon Aventure" },
      ]),
    ).toEqual([]);
  });
});
