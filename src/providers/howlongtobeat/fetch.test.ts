import { beforeEach, describe, expect, it, vi } from "vitest";

const readHowLongToBeatSearchEvidence = vi.fn();
const promoteHowLongToBeatSearchEvidence = vi.fn();

vi.mock("./durableEvidence", () => ({
  howLongToBeatSearchEvidenceUrl: (input: {
    query: string;
    platform?: string;
  }) => {
    const url = new URL("https://howlongtobeat.com/search");
    url.searchParams.set("q", input.query.trim());
    if (input.platform?.trim()) {
      url.searchParams.set("platform", input.platform.trim());
    }
    return url.toString();
  },
  readHowLongToBeatSearchEvidence: (...args: unknown[]) =>
    readHowLongToBeatSearchEvidence(...args),
  promoteHowLongToBeatSearchEvidence: (...args: unknown[]) =>
    promoteHowLongToBeatSearchEvidence(...args),
}));

const httpGetMock = vi.fn();
const httpPostMock = vi.fn();

vi.mock("@/lib/http/httpClient", () => ({
  httpGet: (...args: unknown[]) => httpGetMock(...args),
  httpPost: (...args: unknown[]) => httpPostMock(...args),
}));

import {
  howLongToBeatSearchPathFromScript,
  resetHowLongToBeatSessionForTests,
  searchHowLongToBeat,
} from "./fetch";

describe("searchHowLongToBeat", () => {
  beforeEach(() => {
    httpGetMock.mockReset();
    httpPostMock.mockReset();
    readHowLongToBeatSearchEvidence.mockReset();
    promoteHowLongToBeatSearchEvidence.mockReset();
    readHowLongToBeatSearchEvidence.mockResolvedValue(null);
    promoteHowLongToBeatSearchEvidence.mockResolvedValue(undefined);
    resetHowLongToBeatSessionForTests();
  });

  it("réutilise ProviderEvidence SearchYield sans HTTP", async () => {
    const hits = [
      {
        game_id: 2127,
        game_name: "Hades",
        comp_main: 12345,
      },
    ];
    readHowLongToBeatSearchEvidence.mockResolvedValueOnce(hits);

    await expect(
      searchHowLongToBeat("Hades", "Nintendo Switch"),
    ).resolves.toEqual(hits);
    expect(httpGetMock).not.toHaveBeenCalled();
    expect(httpPostMock).not.toHaveBeenCalled();
    expect(promoteHowLongToBeatSearchEvidence).not.toHaveBeenCalled();
  });

  it("promotes SearchYield after init+POST search", async () => {
    httpGetMock.mockResolvedValueOnce({
      status: 200,
      data: { token: "tok" },
    });
    httpPostMock.mockResolvedValueOnce({
      status: 200,
      data: {
        data: [
          {
            game_id: 2127,
            game_name: "Hades",
            comp_main: 12345,
          },
        ],
      },
    });

    const hits = await searchHowLongToBeat("Hades", "Nintendo Switch");
    expect(hits[0]?.game_id).toBe(2127);
    expect(promoteHowLongToBeatSearchEvidence).toHaveBeenCalledWith(
      "https://howlongtobeat.com/search?q=Hades&platform=Nintendo+Switch",
      expect.arrayContaining([expect.objectContaining({ game_id: 2127 })]),
      { answeredEmpty: true },
    );
  });

  it("envoie le jeton seul et les filtres au format de recherche du site", async () => {
    httpGetMock.mockResolvedValueOnce({ status: 200, data: { token: "tok" } });
    httpPostMock.mockResolvedValueOnce({ status: 200, data: { data: [] } });

    await searchHowLongToBeat("Grand Theft Auto IV", "Xbox 360");

    expect(httpGetMock.mock.calls[0]?.[0]).toMatch(
      /^https:\/\/howlongtobeat\.com\/api\/search\/site\/init\?t=\d+$/,
    );
    const [url, body, options] = httpPostMock.mock.calls[0] as [
      string,
      string,
      { headers: Record<string, string> },
    ];
    expect(url).toBe("https://howlongtobeat.com/api/search/site");
    expect(options.headers["x-auth-token"]).toBe("tok");
    const payload = JSON.parse(body);
    expect(payload.searchTerms).toEqual(["Grand", "Theft", "Auto", "IV"]);
    expect(payload.searchOptions.games.platform).toEqual({
      mode: "include",
      values: ["Xbox 360"],
    });
    expect(payload.searchOptions.games.gameplay.genre).toEqual({
      mode: "include",
      values: [],
    });
  });

  it("réutilise le jeton d'une recherche à l'autre", async () => {
    httpGetMock.mockResolvedValue({ status: 200, data: { token: "tok" } });
    httpPostMock.mockResolvedValue({ status: 200, data: { data: [] } });

    await searchHowLongToBeat("Hades");
    await searchHowLongToBeat("Celeste");

    expect(httpGetMock).toHaveBeenCalledTimes(1);
    expect(httpPostMock).toHaveBeenCalledTimes(2);
  });

  it("redemande un jeton quand le site refuse le sien (403)", async () => {
    httpGetMock
      .mockResolvedValueOnce({ status: 200, data: { token: "old" } })
      .mockResolvedValueOnce({ status: 200, data: { token: "new" } });
    httpPostMock
      .mockResolvedValueOnce({ status: 403, data: {} })
      .mockResolvedValueOnce({
        status: 200,
        data: { data: [{ game_id: 1, game_name: "Hades" }] },
      });

    const hits = await searchHowLongToBeat("Hades");

    expect(hits).toHaveLength(1);
    const headers = (
      httpPostMock.mock.calls[1]?.[2] as {
        headers: Record<string, string>;
      }
    ).headers;
    expect(headers["x-auth-token"]).toBe("new");
  });

  it("retrouve le chemin dans le JS du site quand l'ancien répond 404", async () => {
    httpGetMock.mockImplementation(async (url: string) => {
      if (url.includes("/api/search/site/init"))
        return { status: 404, data: "" };
      if (url === "https://howlongtobeat.com/")
        return {
          status: 200,
          data: '<script src="/_next/static/chunks/a1.js"></script><script src="/_next/static/chunks/b2.js"></script>',
        };
      if (url.endsWith("/a1.js")) return { status: 200, data: "var x=1;" };
      if (url.endsWith("/b2.js"))
        return {
          status: 200,
          data: "let e=await fetch(`/api/find/v2/init?t=${Date.now()}`);",
        };
      if (url.includes("/api/find/v2/init"))
        return { status: 200, data: { token: "tok" } };
      return { status: 404, data: "" };
    });
    httpPostMock.mockResolvedValueOnce({ status: 200, data: { data: [] } });

    await searchHowLongToBeat("Hades");

    expect(httpPostMock.mock.calls[0]?.[0]).toBe(
      "https://howlongtobeat.com/api/find/v2",
    );
  });
});

describe("howLongToBeatSearchPathFromScript", () => {
  it("lit le chemin de l'appel init du bundle", () => {
    expect(
      howLongToBeatSearchPathFromScript(
        "er=async()=>{let e=await fetch(`/api/search/site/init?t=${Date.now()}`);",
      ),
    ).toBe("/api/search/site");
    expect(howLongToBeatSearchPathFromScript('fetch("/api/user")')).toBeNull();
  });
});
