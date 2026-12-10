import { describe, expect, it } from "vitest";
import { comparisonKeySimilarity } from "@/core/enrich/titles/keySimilarity";

describe("comparisonKeySimilarity", () => {
  it("vaut 0 sur une clé vide et 1 sur deux clés égales", () => {
    expect(comparisonKeySimilarity("", "halo", { containedScore: 0.9 })).toBe(
      0,
    );
    expect(
      comparisonKeySimilarity("halo 2", "halo 2", { containedScore: 0.9 }),
    ).toBe(1);
  });

  it("donne la note d'inclusion quand une clé contient l'autre", () => {
    expect(
      comparisonKeySimilarity("mario kart", "mario kart wii", {
        containedScore: 0.86,
      }),
    ).toBe(0.86);
  });

  it("ignore l'inclusion d'une clé trop courte", () => {
    const options = { containedScore: 0.9, minContainedLength: 4 };
    expect(comparisonKeySimilarity("ico", "ico hd", options)).toBe(0.5);
    expect(
      comparisonKeySimilarity("leela", "deepak chopra leela", options),
    ).toBe(0.9);
  });

  it("garde les numéros de suite : une suite n'est pas le jeu", () => {
    const score = comparisonKeySimilarity("mario kart 7", "mario kart 8", {
      containedScore: 0.86,
    });
    expect(score).toBeCloseTo(1 - 1 / 12);
  });

  it("prend le meilleur entre mots communs et distance quand on le demande", () => {
    const a = "star wars force unleashed";
    const b = "force unleashed star wars";
    const withoutTokens = comparisonKeySimilarity(a, b, {
      containedScore: 0.9,
    });
    expect(withoutTokens).toBeLessThan(1);
    expect(
      comparisonKeySimilarity(a, b, {
        containedScore: 0.9,
        tokenOverlap: true,
      }),
    ).toBe(1);
  });
});
