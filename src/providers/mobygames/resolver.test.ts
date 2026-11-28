import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import covers from "./fixtures/covers.json";
import error429 from "./fixtures/error-429.json";
import gamePlatform from "./fixtures/game-platform.json";
import gamesNormal from "./fixtures/games-normal.json";
import platforms from "./fixtures/platforms.json";
import screenshots from "./fixtures/screenshots.json";

const h = vi.hoisted(() => ({ httpGet: vi.fn() }));

vi.mock("@/lib/http/httpClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/http/httpClient")>()),
  httpGet: h.httpGet,
}));

import {
  isMobyGamesQuotaBlocked,
  resetMobyGamesQuotaBlockForTests,
} from "./quota";
import { fetchFromMobyGames } from "./resolver";

/** Sert les fixtures par chemin d'endpoint ; aucun appel réseau. */
function routeFixtures(url: string) {
  const path = new URL(url).pathname.replace(/^\/v1/, "");
  if (path === "/platforms") return platforms;
  if (path === "/games") return gamesNormal;
  if (/^\/games\/\d+\/platforms\/\d+\/covers$/.test(path)) return covers;
  if (/^\/games\/\d+\/platforms\/\d+\/screenshots$/.test(path))
    return screenshots;
  if (/^\/games\/\d+\/platforms\/\d+$/.test(path)) return gamePlatform;
  throw new Error(`unexpected MobyGames path ${path}`);
}

beforeEach(() => {
  resetMobyGamesQuotaBlockForTests();
  h.httpGet.mockReset();
  h.httpGet.mockImplementation(async (url: string) => ({
    status: 200,
    data: routeFixtures(url),
  }));
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("fetchFromMobyGames", () => {
  it("makes no call and returns null without an API key", async () => {
    vi.stubEnv("MOBYGAMES_API_KEY", "");
    expect(
      await fetchFromMobyGames("The X-Files Game", "PlayStation"),
    ).toBeNull();
    expect(h.httpGet).not.toHaveBeenCalled();
  });

  it("resolves title + platform through the four documented endpoints", async () => {
    vi.stubEnv("MOBYGAMES_API_KEY", "abc+def");
    const result = await fetchFromMobyGames("The X-Files Game", "PlayStation");

    expect(result?.title).toBe("The X-Files Game");
    expect(result?.platformKey).toBeTruthy();
    expect(
      result?.attachments?.some((entry) => entry.type === "screenshot"),
    ).toBe(true);

    const calls = h.httpGet.mock.calls.map(([url, options]) => ({
      path: new URL(url as string).pathname,
      params: (options as { params: Record<string, unknown> }).params,
      minIntervalMs: (options as { minIntervalMs?: number }).minIntervalMs,
    }));
    expect(calls.map((call) => call.path)).toEqual([
      "/v1/platforms",
      "/v1/games",
      "/v1/games/1/platforms/6",
      "/v1/games/1/platforms/6/covers",
      "/v1/games/1/platforms/6/screenshots",
    ]);
    expect(calls[1].params).toMatchObject({
      title: "The X-Files Game",
      platform: 6,
      format: "normal",
      api_key: "abc+def",
    });
    // Doc : 1 requête / seconde au plus.
    expect(calls.every((call) => (call.minIntervalMs ?? 0) >= 1000)).toBe(true);
  });

  it("stays empty for a title MobyGames does not know", async () => {
    vi.stubEnv("MOBYGAMES_API_KEY", "k");
    expect(await fetchFromMobyGames("Super Mario 64")).toBeNull();
  });

  it("pauses lookups after a 429", async () => {
    vi.stubEnv("MOBYGAMES_API_KEY", "k");
    h.httpGet.mockResolvedValue({ status: 429, data: error429 });
    expect(await fetchFromMobyGames("The X-Files Game")).toBeNull();
    expect(isMobyGamesQuotaBlocked()).toBe(true);

    h.httpGet.mockClear();
    expect(await fetchFromMobyGames("The X-Files Game")).toBeNull();
    expect(h.httpGet).not.toHaveBeenCalled();
  });
});
