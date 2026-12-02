import { describe, expect, it } from "vitest";

import {
  shelfAlreadyInTitle,
  shelfQualifiedTitle,
  shelfQualifiedTitles,
} from "./shelfQualifiedTitle";

describe("shelfAlreadyInTitle", () => {
  it("reconnaît le nom d'étagère déjà présent dans le titre", () => {
    expect(shelfAlreadyInTitle("Unlock!", "Unlock! Le donjon")).toBe(true);
    expect(shelfAlreadyInTitle("Mangas", "Manga Naruto 37")).toBe(true);
    expect(shelfAlreadyInTitle("Unlock!", "Short Adventures : La Momie")).toBe(
      false,
    );
  });
});

describe("shelfQualifiedTitle", () => {
  it("préfixe le titre par l'étagère quand elle ajoute du contexte", () => {
    expect(
      shelfQualifiedTitle(
        "Short Adventures : Le Réveil de la Momie",
        "Unlock!",
      ),
    ).toBe("Unlock! Short Adventures : Le Réveil de la Momie");
    expect(shelfQualifiedTitle("Là-haut", "Blu-ray")).toBe("Blu-ray Là-haut");
  });

  it("rien quand l'étagère est déjà dans le titre ou absente", () => {
    expect(shelfQualifiedTitle("Unlock! Le donjon", "Unlock!")).toBeNull();
    expect(shelfQualifiedTitle("Anastasia", null)).toBeNull();
    expect(shelfQualifiedTitle("  ", "DVD")).toBeNull();
  });
});

describe("shelfQualifiedTitles", () => {
  it("donne l'étagère devant (série) et derrière (format)", () => {
    expect(shelfQualifiedTitles("Là-haut", "Blu-ray")).toEqual([
      "Blu-ray Là-haut",
      "Là-haut Blu-ray",
    ]);
    expect(shelfQualifiedTitles("Unlock! Le donjon", "Unlock!")).toEqual([]);
  });
});
