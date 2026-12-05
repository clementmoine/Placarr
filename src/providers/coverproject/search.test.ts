import { readFileSync } from "node:fs";
import { join } from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/http/htmlPage", () => ({ fetchHtmlPage: vi.fn() }));

import { fetchHtmlPage } from "@/lib/http/htmlPage";

import {
  coverProjectGameUrl,
  coverProjectSearchUrl,
  fetchCoverFromCoverProjectSite,
  parseCoverProjectGameCovers,
  parseCoverProjectSearchResults,
  pickCoverProjectGame,
  pickCoverProjectRetailCover,
} from "./search";

const fixture = (name: string) =>
  readFileSync(join(__dirname, "fixtures", name), "utf8");
const SEARCH_HTML = fixture("search-delta-force.html");
const GAME_HTML = fixture("game-mario-kart-ds.html");
const CDN = "https://coverproject.sfo2.cdn.digitaloceanspaces.com";

const mockedFetchHtmlPage = vi.mocked(fetchHtmlPage);

beforeEach(() => {
  mockedFetchHtmlPage.mockReset();
});

describe("coverProjectSearchUrl", () => {
  it("retire les séparateurs de sous-titre : le site cherche la chaîne telle quelle", () => {
    expect(coverProjectSearchUrl("Delta Force: Urban Warfare")).toBe(
      "https://www.thecoverproject.net/view.php?searchstring=Delta%20Force%20Urban%20Warfare",
    );
    expect(coverProjectSearchUrl("Batman - Arkham Asylum")).toBe(
      "https://www.thecoverproject.net/view.php?searchstring=Batman%20Arkham%20Asylum",
    );
    expect(coverProjectSearchUrl("Colin McRae Rally 2.0")).toBe(
      "https://www.thecoverproject.net/view.php?searchstring=Colin%20McRae%20Rally%202.0",
    );
    expect(coverProjectSearchUrl("Spider-Man")).toBe(
      "https://www.thecoverproject.net/view.php?searchstring=Spider-Man",
    );
  });
});

describe("parseCoverProjectSearchResults", () => {
  it("lit chaque jeu de la recherche du site avec sa plateforme", () => {
    expect(parseCoverProjectSearchResults(SEARCH_HTML)).toEqual([
      {
        gameId: "20650",
        title: "Delta Force Urban Warfare",
        platformLabel: "PS1",
      },
    ]);
  });
});

describe("pickCoverProjectGame", () => {
  const hits = [
    { gameId: "1", title: "Delta Force Urban Warfare", platformLabel: "PS1" },
    { gameId: "2", title: "Delta Force", platformLabel: "PC" },
    { gameId: "3", title: "Mario Kart DS", platformLabel: "DS" },
  ];

  it("ne retient que le titre exact sur la même plateforme", () => {
    expect(
      pickCoverProjectGame(hits, "Delta Force: Urban Warfare", "ps1")?.gameId,
    ).toBe("1");
    expect(pickCoverProjectGame(hits, "Delta Force", "ps1")).toBeNull();
    expect(
      pickCoverProjectGame(hits, "Delta Force Urban Warfare", "ps2"),
    ).toBeNull();
  });

  it("sans plateforme connue, n'accepte qu'un titre sans homonyme", () => {
    expect(pickCoverProjectGame(hits, "Mario Kart DS", null)?.gameId).toBe("3");
    expect(
      pickCoverProjectGame(
        [...hits, { gameId: "4", title: "Mario Kart DS", platformLabel: "PC" }],
        "Mario Kart DS",
        null,
      ),
    ).toBeNull();
  });
});

describe("parseCoverProjectGameCovers", () => {
  it("lit les jaquettes de la page de jeu avec leur pays", () => {
    expect(parseCoverProjectGameCovers(GAME_HTML)).toEqual([
      {
        coverId: "321",
        label: "Retail Cover",
        country: "us",
        imageUrl: `${CDN}/nintendo_ds/ds_mariokartds_thumb.jpg`,
      },
      {
        coverId: "2282",
        label: "Retail Cover",
        country: "au",
        imageUrl: `${CDN}/nintendo_ds/ds_mariokartds_au_thumb.jpg`,
      },
      {
        coverId: "21753",
        label: "Retail Cover",
        country: "gb",
        imageUrl: `${CDN}/nintendo_ds/nintendo_ds.mariokartds_GB.16517744841474286675_thumb.jpg`,
      },
      {
        coverId: "7431",
        label: "Custom Cover",
        country: "us",
        imageUrl: `${CDN}/nintendo_ds/ds_mariokartds_2_thumb.jpg`,
      },
      {
        coverId: "2286",
        label: "Game Cart Label",
        country: "au",
        imageUrl: `${CDN}/nintendo_ds/label_ds_mariokartds_au_thumb.jpg`,
      },
    ]);
  });

  it("préfère la jaquette du commerce de la région la plus proche", () => {
    const cover = pickCoverProjectRetailCover(
      parseCoverProjectGameCovers(GAME_HTML),
    );
    // `au` est rangée « eu » par la table partagée, devant `gb` (« uk »).
    expect(cover?.coverId).toBe("2282");
  });
});

describe("fetchCoverFromCoverProjectSite", () => {
  it("recherche, ouvre le jeu aligné et rend sa jaquette avec la page source", async () => {
    mockedFetchHtmlPage.mockImplementation(async (url: string) =>
      url === coverProjectSearchUrl("Mario Kart DS")
        ? SEARCH_HTML.replace(
            'game_id=20650" "="">Delta Force Urban Warfare (PS1)',
            'game_id=674" "="">Mario Kart DS (DS)',
          )
        : url === coverProjectGameUrl("674")
          ? GAME_HTML
          : null,
    );

    const cover = await fetchCoverFromCoverProjectSite(
      "Mario Kart DS",
      "Nintendo DS",
    );

    expect(cover).toEqual({
      url: `${CDN}/nintendo_ds/ds_mariokartds_au_thumb.jpg`,
      sourceUrl: coverProjectGameUrl("674"),
      country: "au",
    });
    expect(mockedFetchHtmlPage).toHaveBeenCalledTimes(2);
    expect(mockedFetchHtmlPage.mock.calls[0][1]).toMatchObject({ flare: true });
  });

  it("n'ouvre aucune page de jeu quand la recherche ne contient pas le titre", async () => {
    mockedFetchHtmlPage.mockResolvedValue(SEARCH_HTML);

    await expect(
      fetchCoverFromCoverProjectSite("Colin McRae Rally", "PlayStation"),
    ).resolves.toBeNull();
    expect(mockedFetchHtmlPage).toHaveBeenCalledTimes(1);
  });
});
