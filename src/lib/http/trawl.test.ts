import { afterEach, describe, expect, it, vi } from "vitest";

import { httpPost } from "@/lib/http/httpClient";
import { trawlScrapePage } from "./trawl";

vi.mock("@/lib/http/httpClient", () => ({
  httpPost: vi.fn(),
}));

describe("trawlScrapePage", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetAllMocks();
  });

  it("appelle l'API native /scrape via TRAWL_URL", async () => {
    vi.stubEnv("TRAWL_URL", "http://trawl.test/");
    vi.mocked(httpPost).mockResolvedValueOnce({
      data: {
        url: "https://example.com/",
        statusCode: 200,
        html: "<main>ok</main>",
      },
    } as never);

    await expect(
      trawlScrapePage("https://example.com/", {
        signal: new AbortController().signal,
      }),
    ).resolves.toEqual({
      url: "https://example.com/",
      statusCode: 200,
      html: "<main>ok</main>",
    });

    expect(httpPost).toHaveBeenCalledWith(
      "http://trawl.test/scrape",
      {
        url: "https://example.com/",
        maxTimeout: 60_000,
        solveEmbeddedCaptchas: false,
      },
      expect.objectContaining({ timeout: 65_000 }),
    );
  });
});
