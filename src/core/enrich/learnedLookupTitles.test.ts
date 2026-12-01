import { describe, expect, it } from "vitest";

import { learnedLookupTitles } from "./learnedLookupTitles";

const catalogue = {
  title: "Professor Layton and the Diabolical Box",
  regionalTitles: [
    { text: "Il Professor Layton e lo Scrigno di Pandora", region: "Italy" },
    { text: "Professeur Layton et la Boite de Pandore", region: "France" },
    { text: "Professor Layton and Pandora's Box", region: "Europe" },
  ],
};

describe("learnedLookupTitles", () => {
  it("adds the canonical title, and the preferred-region title when it is new", () => {
    // Le titre FR est déjà la requête de l'utilisateur (accents à part) ; les
    // titres d'autres régions (Italie…) ne sont pas des requêtes utiles.
    expect(
      learnedLookupTitles(
        [catalogue],
        ["Professeur Layton et la boîte de Pandore"],
      ),
    ).toEqual(["Professor Layton and the Diabolical Box"]);
    expect(learnedLookupTitles([catalogue], ["Layton 2"])).toEqual([
      "Professor Layton and the Diabolical Box",
      "Professeur Layton et la Boite de Pandore",
    ]);
  });

  it("ajoute le titre mondial quand la source a retenu le titre régional", () => {
    // ScreenScraper retient « Alexandra Ledermann 2 : … » (FR) ; LaunchBox ne
    // connaît le jeu que sous son titre mondial « Petz - Horsez 2 ».
    const source = {
      title: "Alexandra Ledermann 2 : Mon Aventure au Haras",
      regionalTitles: [
        { region: "fr", text: "Alexandra Ledermann 2 : Mon Aventure au Haras" },
        { region: "wor", text: "Petz - Horsez 2" },
      ],
    };
    expect(learnedLookupTitles([source], ["Alexandra Ledermann 2"])).toEqual([
      "Alexandra Ledermann 2 : Mon Aventure au Haras",
      "Petz - Horsez 2",
    ]);
  });

  it("never repeats a query already tried, accents and case aside", () => {
    expect(
      learnedLookupTitles(
        [catalogue],
        ["professor layton and the diabolical box"],
      ),
    ).not.toContain("Professor Layton and the Diabolical Box");
  });

  it("stays bounded so a source does not fire a dozen extra searches", () => {
    expect(
      learnedLookupTitles([catalogue, catalogue, catalogue], []).length,
    ).toBeLessThanOrEqual(3);
  });

  it("learns nothing from nothing", () => {
    expect(learnedLookupTitles([], ["x"])).toEqual([]);
  });
});
