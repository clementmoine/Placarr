import { describe, expect, it } from "vitest";

import {
  ccgtraderGameApiUrl,
  ccgtraderSetsApiUrl,
  parseCcgtraderGame,
} from "./fetchGame";
import {
  CCGTRADER_API_ORIGIN,
  CCGTRADER_GAME_FIELDS,
  CCGTRADER_SET_FIELDS,
  ccgtraderAssetUrl,
  ccgtraderGamePageUrl,
} from "./site";

const GAME_ID = "01a1e610-5ed6-7969-a9fa-18e8bb353611";

describe("ccgtrader site helpers", () => {
  it("vise l'API Directus api2 (l'ancien hôte api. répond 404)", () => {
    expect(CCGTRADER_API_ORIGIN).toBe("https://api2.ccgtrader.co.uk");
  });

  it("builds game page + Directus asset URLs", () => {
    expect(ccgtraderGamePageUrl("pokemon-tcg")).toBe(
      "https://www.ccgtrader.net/games/pokemon-tcg",
    );
    expect(ccgtraderAssetUrl("01a1e661-c799-7918-9ca5-e2791077d3af")).toBe(
      `${CCGTRADER_API_ORIGIN}/assets/01a1e661-c799-7918-9ca5-e2791077d3af`,
    );
    expect(ccgtraderAssetUrl("abc", "card-large")).toBe(
      `${CCGTRADER_API_ORIGIN}/assets/abc?key=card-large`,
    );
  });

  it("queries /items/game by slug", () => {
    const url = ccgtraderGameApiUrl("dragon-ball-super-card-game");
    expect(url).toContain(`${CCGTRADER_API_ORIGIN}/items/game?`);
    expect(url).toContain(
      "filter%5Bslug%5D%5B_eq%5D=dragon-ball-super-card-game",
    );
    expect(url).toContain(`fields=${CCGTRADER_GAME_FIELDS.join(",")}`);
    expect(url).toContain("limit=1");
  });

  it("queries every /items/set of a game, series included", () => {
    const url = ccgtraderSetsApiUrl(GAME_ID);
    expect(url).toContain(`${CCGTRADER_API_ORIGIN}/items/set?`);
    expect(url).toContain(`filter%5Bgame_id%5D%5B_eq%5D=${GAME_ID}`);
    expect(url).toContain(`fields=${CCGTRADER_SET_FIELDS.join(",")}`);
    expect(url).toContain("limit=-1");
    expect(CCGTRADER_SET_FIELDS).toContain("series_id.name");
    // Champ fermé au public sur api2 : le demander fait échouer la requête.
    expect(CCGTRADER_SET_FIELDS).not.toContain("status");
  });
});

describe("parseCcgtraderGame", () => {
  it("groups sets by series, ordered by series then set sort", () => {
    const game = parseCcgtraderGame(
      {
        id: GAME_ID,
        name: "Dragon Ball Super Card Game",
        slug: "dragon-ball-super-card-game",
        publisher: "Bandai",
        in_print: true,
        publication_date: "2017-07-28",
      },
      [
        {
          id: "s-promo",
          name: "DBS Promo Cards",
          slug: "dbs-promo-cards-p",
          release_date: null,
          sort: null,
          series_id: { id: "promo", name: "DBS: Promo Cards", sort: 2 },
        },
        {
          id: "s-bt2",
          name: "Union Force [BT2]",
          slug: "union-force-bt2",
          release_date: "2017-11-10T00:00:00",
          sort: 2,
          series_id: { id: "bt", name: "DBS: BT Block", sort: 1 },
        },
        {
          id: "s-bt1",
          name: "Galactic Battle",
          slug: "galactic-battle-bt1",
          release_date: "2017-07-28T00:00:00",
          sort: 1,
          series_id: { id: "bt", name: "DBS: BT Block", sort: 1 },
        },
        { id: "empty", name: "", slug: "" },
      ],
      "dragon-ball-super-card-game",
    );

    expect(game.id).toBe(GAME_ID);
    expect(game.urlTitle).toBe("dragon-ball-super-card-game");
    expect(game.pageUrl).toBe(
      "https://www.ccgtrader.net/games/dragon-ball-super-card-game",
    );
    expect(game.series).toEqual([
      { id: "bt", name: "DBS: BT Block", sort: 1 },
      { id: "promo", name: "DBS: Promo Cards", sort: 2 },
    ]);
    expect(game.sets).toEqual([
      {
        id: "s-bt1",
        name: "Galactic Battle",
        urlTitle: "galactic-battle-bt1",
        releaseDate: "2017-07-28T00:00:00",
        status: null,
        seriesName: "DBS: BT Block",
      },
      {
        id: "s-bt2",
        name: "Union Force [BT2]",
        urlTitle: "union-force-bt2",
        releaseDate: "2017-11-10T00:00:00",
        status: null,
        seriesName: "DBS: BT Block",
      },
      {
        id: "s-promo",
        name: "DBS Promo Cards",
        urlTitle: "dbs-promo-cards-p",
        releaseDate: null,
        status: null,
        seriesName: "DBS: Promo Cards",
      },
    ]);
  });
});
