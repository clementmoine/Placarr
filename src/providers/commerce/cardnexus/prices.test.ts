import { describe, expect, it } from "vitest";

import { productSourceUrl } from "./prices";

describe("productSourceUrl", () => {
  // 2026-12-21 : `https://cardnexus.com/product/<id>` rend 404 (audit
  // Lorcana). Le site sert ses fiches sous
  // `/fr/explore/<jeu>/<extension>/<card|sealed>/<slug>-<id>` et redirige vers
  // l'adresse canonique tant que le jeu, la nature et l'id sont justes.
  it("forme le lien d'une carte sous l'exploration du jeu", () => {
    expect(
      productSourceUrl({
        id: 11456,
        gameId: "lorcana",
        name: "Crystal Gate - Unbreakable Boundary",
        productType: "card",
        expansion: { code: "QU1", name: "Illumineer's Quest: Palace Heist" },
      }),
    ).toBe(
      "https://cardnexus.com/fr/explore/lorcana/illumineer-s-quest-palace-heist/card/crystal-gate-unbreakable-boundary-11456",
    );
  });

  it("forme le lien d'un scellé et préfère le slug que la source publie", () => {
    expect(
      productSourceUrl({
        id: 261084,
        gameId: "lorcana",
        name: "Hyperia City Booster Box",
        nameSlug: "hyperia-city-booster-box",
        productType: "booster-box",
        expansion: { code: "14" },
      }),
    ).toBe(
      "https://cardnexus.com/fr/explore/lorcana/14/sealed/hyperia-city-booster-box-261084",
    );
  });
});
