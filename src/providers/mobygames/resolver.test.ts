import { afterEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  search: vi.fn(),
  detail: vi.fn(),
  covers: vi.fn(),
  screenshots: vi.fn(),
}));

vi.mock("./fetch", () => ({
  searchMobyGamesByTitle: h.search,
  fetchMobyGamesGameDetail: h.detail,
  fetchMobyGamesCovers: h.covers,
  fetchMobyGamesScreenshots: h.screenshots,
}));

import { detectPlatformKey } from "@/core/identify/query";

import { fetchFromMobyGames } from "./resolver";

const candidate = {
  game_id: 42715,
  title: "Professor Layton and the Diabolical Box",
  moby_url:
    "https://www.mobygames.com/game/42715/professor-layton-and-the-diabolical-box/",
  alternate_titles: [{ title: "Professeur Layton et la Boîte de Pandore" }],
  platforms: [
    {
      platform_id: 0,
      platform_name: "Nintendo DS",
      first_release_date: "2007",
    },
  ],
};

const detail = {
  game: {
    ...candidate,
    description: "Puzzle adventure game.",
    genres: [
      { genre_category: "basic genres", genre_id: 0, genre_name: "Puzzle" },
    ],
    moby_score: 8.3,
    sample_cover: {
      image:
        "https://cdn.mobygames.com/covers/5483089-professor-layton-front.jpg",
    },
  },
  platform: {
    game_id: candidate.game_id,
    platform_id: 0,
    platform_name: "Nintendo DS",
    first_release_date: "2007-11-29",
    attributes: [
      {
        attribute_category_name: "Number of Players",
        attribute_name: "1 Player",
      },
    ],
    releases: [
      {
        companies: [
          {
            company_id: 0,
            company_name: "Level-5 Inc.",
            role: "published by",
          },
        ],
      },
    ],
  },
};

afterEach(() => {
  h.search.mockReset();
  h.detail.mockReset();
  h.covers.mockReset();
  h.screenshots.mockReset();
});

describe("fetchFromMobyGames", () => {
  it("maps matching metadata and only the requested platform's galleries", async () => {
    h.search.mockResolvedValue([candidate]);
    h.detail.mockResolvedValue(detail);
    h.covers.mockResolvedValue([
      {
        platform_name: "Nintendo DS",
        countries: ["France"],
        covers: [
          {
            image: "https://cdn.mobygames.com/layton-front.webp",
            scan_of: "Front Cover",
          },
        ],
      },
      {
        platform_name: "PlayStation 2",
        countries: ["France"],
        covers: [
          {
            image: "https://cdn.mobygames.com/other-front.webp",
            scan_of: "Front Cover",
          },
        ],
      },
    ]);
    h.screenshots.mockResolvedValue([
      {
        image: "https://cdn.mobygames.com/layton-shot.webp",
        caption: "Title screen",
        platforms: ["nintendo ds"],
      },
      {
        image: "https://cdn.mobygames.com/other-shot.webp",
        caption: "Other platform",
        platforms: ["playstation 2"],
      },
    ]);

    const result = await fetchFromMobyGames(
      "Professeur Layton et la Boîte de Pandore",
      "Nintendo DS",
    );

    expect(result).toMatchObject({
      title: "Professor Layton and the Diabolical Box",
      platformKey: detectPlatformKey("Nintendo DS"),
      releaseDate: "2007-11-29",
      externalIds: { mobygames: "42715" },
    });
    expect(result?.attachments?.map((attachment) => attachment.url)).toEqual([
      "https://cdn.mobygames.com/layton-front.webp",
      "https://cdn.mobygames.com/layton-shot.webp",
    ]);
    expect(
      result?.observations?.every((observation) =>
        observation.provenance.evidenceSignals.includes("platform_match"),
      ),
    ).toBe(true);
    expect(h.search).toHaveBeenCalledWith(
      "Professeur Layton et la Boîte de Pandore",
    );
  });

  it("rejects a known platform mismatch rather than returning a wrong game's version", async () => {
    h.search.mockResolvedValue([candidate]);
    h.detail.mockResolvedValue(detail);

    await expect(
      fetchFromMobyGames(
        "Professor Layton and the Diabolical Box",
        "PlayStation 2",
      ),
    ).resolves.toBeNull();
    expect(h.covers).not.toHaveBeenCalled();
    expect(h.screenshots).not.toHaveBeenCalled();
  });

  it("rejects a weak title match before fetching the game page", async () => {
    h.search.mockResolvedValue([{ ...candidate, title: "Super Mario 64" }]);

    await expect(
      fetchFromMobyGames("Professor Layton and the Diabolical Box"),
    ).resolves.toBeNull();
    expect(h.detail).not.toHaveBeenCalled();
  });
});
