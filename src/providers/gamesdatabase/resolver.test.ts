import { readFileSync } from "node:fs";

import { AxiosHeaders } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { httpGet, httpPost } from "@/lib/http/httpClient";

import { fetchFromGamesDatabase } from "./resolver";

vi.mock("@/lib/http/httpClient", () => ({
  httpGet: vi.fn(),
  httpPost: vi.fn(),
}));

const search = readFileSync(
  new URL("./fixtures/search.html", import.meta.url),
  "utf8",
);
const detail = readFileSync(
  new URL("./fixtures/game.html", import.meta.url),
  "utf8",
);
const gameUrl =
  "https://www.gamesdatabase.org/game/nintendo-snes/super-mario-all-stars-super-mario-world";
const query = "Super Mario All-stars + Super Mario World";

function response(data: string, location?: string) {
  return {
    data,
    status: location ? 302 : 200,
    statusText: location ? "Found" : "OK",
    headers: location ? { location } : {},
    config: { headers: new AxiosHeaders() },
  };
}

describe("Games Database", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("follows a single search result for a title with a curly apostrophe", async () => {
    const tinglePath =
      "/game/nintendo-ds/freshly-picked-tingles-rosy-rupeeland";
    const tinglePage = `<h1>Freshly-picked - Tingle's Rosy Rupeeland - <A HREF="/system-nintendo_ds">Nintendo DS</A></h1>`;
    vi.mocked(httpGet)
      .mockResolvedValueOnce(response("", tinglePath))
      .mockResolvedValueOnce(response(tinglePage));

    const result = await fetchFromGamesDatabase(
      "Freshly-Picked Tingle’s Rosy Rupeeland",
      "Nintendo DS",
    );

    const [searchUrl, searchOptions] = vi.mocked(httpGet).mock.calls[0];
    expect(new URL(searchUrl).searchParams.get("searchtext")).toBe(
      "Freshly-Picked Tingle's Rosy Rupeeland",
    );
    expect(searchOptions?.maxRedirects).toBe(0);
    expect(vi.mocked(httpGet).mock.calls[1][0]).toBe(
      `https://www.gamesdatabase.org${tinglePath}`,
    );
    expect(httpPost).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      title: "Freshly-picked - Tingle's Rosy Rupeeland",
      externalIds: {
        gamesdatabase: "nintendo-ds/freshly-picked-tingles-rosy-rupeeland",
      },
    });
  });

  it("opens the matching edition and maps its media with source citations", async () => {
    vi.mocked(httpGet)
      .mockResolvedValueOnce(response(""))
      .mockResolvedValueOnce(
        response(
          search.replaceAll(
            ">Super Mario World</a>",
            ">Super Mario All-stars + Super Mario World</a>",
          ),
        ),
      )
      .mockResolvedValueOnce(response(detail));
    vi.mocked(httpPost).mockResolvedValueOnce(
      response("", new URL(gameUrl).pathname),
    );

    const result = await fetchFromGamesDatabase(query, "SNES");

    const [postUrl, body] = vi.mocked(httpPost).mock.calls[0];
    expect(
      new URL(vi.mocked(httpGet).mock.calls[0][0]).searchParams.get(
        "searchtext",
      ),
    ).toBe(query);
    expect(new URL(postUrl).searchParams.get("searchtext")).toBe(
      "Super Mario All-stars",
    );
    const form = new URLSearchParams(String(body));
    expect(form.get("__VIEWSTATE")).toBe("fixture&state");
    expect(form.get("__EVENTARGUMENT")).toBe("GAME$9");
    expect(result).toMatchObject({
      title: query,
      platformKey: "snes",
      releaseDate: "1994",
      publishers: [{ name: "Nintendo" }],
      imageUrl: expect.stringContaining("/Box/big/"),
      externalIds: {
        gamesdatabase: "nintendo-snes/super-mario-all-stars-super-mario-world",
      },
      attachments: expect.arrayContaining([
        expect.objectContaining({ type: "cover", platformKey: "snes" }),
        expect.objectContaining({ role: "back", platformKey: "snes" }),
        expect.objectContaining({ type: "screenshot", platformKey: "snes" }),
      ]),
      observations: expect.arrayContaining([
        expect.objectContaining({
          kind: "image",
          role: "cover_front",
          provenance: expect.objectContaining({
            sourceUrl: expect.stringContaining("/artwork-box/"),
          }),
        }),
      ]),
    });
  });

  it("skips a lookup when the title exists on other platforms only", async () => {
    vi.mocked(httpGet).mockResolvedValueOnce(response(search));

    await expect(
      fetchFromGamesDatabase("Super Mario World", "PS5"),
    ).resolves.toBeNull();
    expect(httpPost).not.toHaveBeenCalled();
  });
});
