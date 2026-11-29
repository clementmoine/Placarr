import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  httpGet: vi.fn(),
  flareFallback: vi.fn(),
  recordCircuitFailure: vi.fn(),
  recordCircuitSuccess: vi.fn(),
}));

vi.mock("@/lib/http/httpClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/http/httpClient")>()),
  httpGet: h.httpGet,
}));

vi.mock("@/lib/http/scrapeFetch", () => ({
  fetchGetWithFlareFallback: h.flareFallback,
}));

vi.mock("@/lib/http/circuitBreaker", () => ({
  circuitAllowsRequest: () => true,
  circuitRetryAfterMs: () => 0,
  recordCircuitFailure: h.recordCircuitFailure,
  recordCircuitSuccess: h.recordCircuitSuccess,
}));

import {
  fetchMobyGamesGameDetail,
  parseMobyGamesCoverPage,
  parseMobyGamesDetailPage,
  parseMobyGamesScreenshotsPage,
  parseMobyGamesSearchPage,
  searchMobyGamesByTitle,
} from "./fetch";

const fixture = (name: string) =>
  readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

afterEach(() => {
  h.httpGet.mockReset();
  h.flareFallback.mockReset();
  h.recordCircuitFailure.mockReset();
  h.recordCircuitSuccess.mockReset();
});

describe("MobyGames HTML parsing", () => {
  it("extracts game search hits, aliases, platforms, and rejects non-game rows", () => {
    const games = parseMobyGamesSearchPage(fixture("search.html"));

    expect(games).toHaveLength(1);
    expect(games[0]).toMatchObject({
      game_id: 42715,
      title: "Professor Layton and the Diabolical Box",
      moby_url:
        "https://www.mobygames.com/game/42715/professor-layton-and-the-diabolical-box/",
      platforms: [
        {
          platform_name: "Nintendo DS",
          first_release_date: "2007",
        },
      ],
      alternate_titles: [
        { title: "Layton Kyouju to Akuma no Hako" },
        { title: "Professeur Layton et la Boîte de Pandore" },
      ],
    });
  });

  it("maps JSON-LD and labeled detail fields, but rejects a mismatched page id", () => {
    const detail = parseMobyGamesDetailPage(fixture("detail.html"), 42715);

    expect(detail?.game).toMatchObject({
      game_id: 42715,
      title: "Professor Layton and the Diabolical Box",
      description: "Puzzle adventure game for Nintendo DS.",
      genres: [{ genre_name: "Puzzle" }],
      moby_score: 8.3,
      platforms: [
        {
          platform_name: "Nintendo DS",
          first_release_date: "2007-11-29",
        },
      ],
    });
    expect(detail?.platform?.releases?.[0]?.companies).toEqual(
      expect.arrayContaining([
        { company_id: 0, company_name: "Level-5 Inc.", role: "published by" },
        {
          company_id: 0,
          company_name: "Level-5 Inc.",
          role: "developed by",
        },
      ]),
    );
    expect(detail?.platform?.attributes).toEqual([
      {
        attribute_category_name: "Number of Players",
        attribute_name: "1 Player",
      },
    ]);
    expect(parseMobyGamesDetailPage(fixture("detail.html"), 1)).toBeNull();
  });

  it("keeps cover scan roles, dimensions, country, and platform", () => {
    const [group] = parseMobyGamesCoverPage(fixture("covers.html"));

    expect(group).toMatchObject({
      countries: ["France"],
      platform_name: "Nintendo DS",
      covers: [
        {
          scan_of: "Front Cover",
          width: 495,
          height: 440,
        },
        {
          scan_of: "Back Cover",
          width: 496,
          height: 440,
        },
      ],
    });
  });

  it("extracts screenshot captions and platform from their deep links", () => {
    expect(parseMobyGamesScreenshotsPage(fixture("screenshots.html"))).toEqual([
      expect.objectContaining({
        caption: "Title screen (France)",
        platforms: ["nintendo ds"],
        width: 256,
        height: 384,
      }),
    ]);
  });
});

describe("MobyGames network access", () => {
  it("uses the configured challenge fallback after a direct 403", async () => {
    h.httpGet.mockResolvedValue({ status: 403, data: "challenge" });
    h.flareFallback.mockResolvedValue({
      status: 200,
      data: fixture("search.html"),
      viaFlareSolverr: true,
    });

    const games = await searchMobyGamesByTitle("Professor Layton");

    expect(games[0]?.game_id).toBe(42715);
    expect(h.flareFallback).toHaveBeenCalledWith(
      "https://www.mobygames.com/search/?q=Professor%20Layton",
      expect.objectContaining({ skipDirect: true }),
    );
  });

  it("does not retry or solve an HTTP 429", async () => {
    h.httpGet.mockResolvedValue({ status: 429, data: "rate limited" });

    await expect(searchMobyGamesByTitle("Professor Layton")).resolves.toEqual(
      [],
    );
    expect(h.flareFallback).not.toHaveBeenCalled();
    expect(h.recordCircuitFailure).toHaveBeenCalledOnce();
  });

  it("loads the detail page only from a validated MobyGames game URL", async () => {
    h.httpGet.mockResolvedValue({
      status: 200,
      data: fixture("detail.html"),
    });
    const game = parseMobyGamesSearchPage(fixture("search.html"))[0]!;

    await expect(fetchMobyGamesGameDetail(game)).resolves.toMatchObject({
      game: {
        game_id: 42715,
        title: "Professor Layton and the Diabolical Box",
      },
    });
    await expect(
      fetchMobyGamesGameDetail({
        ...game,
        moby_url: "https://example.com/game/42715/not-moby/",
      }),
    ).resolves.toBeNull();
  });
});
