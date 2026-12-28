import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  parseColekaMcdoBranches,
  parsePokemonComMcdoTiles,
  pokecardexMcdoCampaigns,
} from "./lists";

const link = (code: string, setId: string) => ({
  code,
  setId,
  agreed: 12,
  sourceCards: 12,
  catalogueCards: 12,
  score: 1,
  basis: "content" as const,
  url: `https://www.pokecardex.com/series/${code}`,
});

describe("pokecardexMcdoCampaigns", () => {
  const series = (code: string, year: number, cards: number, group = "") => ({
    code,
    name: `Promo McDonald's ${year}`,
    group: group || "Séries françaises – McDonald's",
    url: `https://www.pokecardex.com/series/${code}`,
    observedAt: "2026-12-27",
    cards: Array.from({ length: cards }, (_, i) => ({
      number: `${i + 1}/${cards}`,
      title: `Carte ${i + 1}`,
      key: String(i + 1),
    })),
  });

  it("tire une campagne FR et une EN de chaque série rattachée", () => {
    const campaigns = pokecardexMcdoCampaigns(
      { series: [series("MC1", 2011, 12), series("M26", 2026, 15)] },
      { links: [link("MC1", "2011bw"), link("M26", "m26")] },
    );
    expect(campaigns[0]).toEqual({
      id: "mc1-fr",
      seriesCode: "MC1",
      setId: "2011bw",
      lang: "fr",
      zone: "FR",
      cardCount: 12,
      label: "Promo McDonald's 2011 FR (PokéCardex MC1)",
    });
    expect(campaigns.map((c) => c.id)).toEqual([
      "mc1-fr",
      "mc1-en",
      "m26-fr",
      "m26-en",
    ]);
  });

  it("laisse les séries sans set, américaines ou d'une autre rubrique", () => {
    expect(
      pokecardexMcdoCampaigns(
        {
          series: [
            series("MC2", 2012, 12),
            series("MC10US", 2021, 25),
            series("SV1", 2023, 12, "Écarlate et Violet"),
          ],
        },
        { links: [link("MC10US", "2021swsh"), link("SV1", "sv01")] },
      ),
    ).toEqual([]);
  });
});

describe("parsePokemonComMcdoTiles", () => {
  const origin =
    "https://mcdn.pokemon.com/pokemon-prod/image/upload/v1/live/static-assets/content-assets";
  const tile = (n: string, size = "full") =>
    `<img src="${origin}/cms2/img/misc/_tiles/happy-meal/2025/01/inline/${size}/${n}-en.png" alt="">`;

  it("compte les vignettes en grand, une fois chacune", () => {
    expect(
      parsePokemonComMcdoTiles(
        [tile("01", "site_search"), tile("01"), tile("02"), tile("02")].join(),
      ),
    ).toEqual({
      baseUrl: origin,
      pathTemplate:
        "cms2/img/misc/_tiles/happy-meal/2025/01/inline/full/{nn}-en.png",
      lang: "en",
      cardCount: 2,
    });
  });

  it("écarte une page sans vignette ou à la suite trouée", () => {
    expect(parsePokemonComMcdoTiles("<p>Page déplacée</p>")).toBeNull();
    expect(parsePokemonComMcdoTiles(tile("01") + tile("03"))).toBeNull();
  });
});

describe("parseColekaMcdoBranches", () => {
  it("garde les feuilles françaises, avec le set de leur série", () => {
    const html = readFileSync(
      path.join(__dirname, "fixtures", "coleka-r241.html"),
      "utf8",
    );
    const branches = parseColekaMcdoBranches(
      html,
      new Map([
        ["M23", "2023sv"],
        ["M24", "2024sv"],
        ["M26", "m26"],
      ]),
    );
    expect(branches.map((b) => [b.id, b.setId, b.listedCount])).toEqual(
      expect.arrayContaining([
        ["m23fr", "2023sv", 15],
        ["m24fr", "2024sv", 15],
        ["m26fr", "m26", 15],
      ]),
    );
    expect(branches).toHaveLength(3);
    expect(branches.find((b) => b.id === "m23fr")).toMatchObject({
      label: "Promo 2023 M23fr",
      listingPath:
        "/fr/cartes-de-collection/cartes-pokemon/cartes-mc-donald-s/promo-2023-m23fr_r35163",
    });
  });
});
