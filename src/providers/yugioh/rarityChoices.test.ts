import { describe, expect, it } from "vitest";

import { distinctRarities, frenchShopRarities } from "./rarityChoices";

describe("raretés d'un même code", () => {
  it("garde chaque rareté une fois, la première en tête", () => {
    expect(
      distinctRarities(["Super Rare", "Ultra Rare", "Super Rare"]),
    ).toEqual(["Super Rare", "Ultra Rare"]);
  });

  it("écarte ce qui n'est pas une rareté et les doublons d'écriture", () => {
    expect(distinctRarities(["New", "Reprint", "Common", "2"])).toEqual([
      "Common",
    ]);
    expect(
      distinctRarities([
        "Extra Secret",
        "Extra Secret Rare",
        "Platinum Secret Rare",
        "PLatinum Secret Rare",
      ]),
    ).toEqual(["Extra Secret Rare", "Platinum Secret Rare"]);
  });

  it("garde une Short Print à côté d'une Commune", () => {
    expect(distinctRarities(["Common", "Short Print"])).toHaveLength(2);
  });

  it("lit les raretés françaises dans l'adresse des tuiles", () => {
    const tile = (slug: string, ref: string | null = "ra03-fr001") => ({
      slug,
      ref,
    });
    const found = frenchShopRarities([
      tile("ra03001-sr-la-bonanza-malveillant"),
      tile("ra03001-psr-la-bonanza-malveillant"),
      tile("ra03001-psr-la-bonanza-malveillant"),
      tile("bach-fr012-sr-la-bataille-du-chaos-ivaldi", "bach-fr012"),
      // Sigle jamais recoupé : rien n'est inventé.
      tile("ra03001-zz-la-bonanza-malveillant"),
      tile("sans-code", null),
    ]);
    expect([...found]).toEqual([
      ["yugioh:ra03-fr001", ["Super Rare", "Secrète Platinum"]],
      ["yugioh:bach-fr012", ["Super Rare"]],
    ]);
  });
});
