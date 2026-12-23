import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/http/flareSolverr", () => ({
  flareSolverrRequestGet: vi.fn(),
  flareSolverrCookiesFor: vi.fn(),
  flareSolverrDownloadImages: vi.fn(),
}));
vi.mock("@/lib/http/trawl", () => ({
  trawlScrapePage: vi.fn(),
}));

import {
  flareSolverrCookiesFor,
  flareSolverrDownloadImages,
  flareSolverrRequestGet,
} from "@/lib/http/flareSolverr";
import { trawlScrapePage } from "@/lib/http/trawl";

import {
  type ChallengeSolver,
  flareSolverrChallengeSolver,
  getChallengeSolver,
  isChallengePage,
  setChallengeSolver,
} from "./challengeSolver";

const mockedRequestGet = vi.mocked(flareSolverrRequestGet);
const mockedCookiesFor = vi.mocked(flareSolverrCookiesFor);
const mockedDownloadImages = vi.mocked(flareSolverrDownloadImages);
const mockedTrawlScrape = vi.mocked(trawlScrapePage);

describe("isChallengePage", () => {
  it("recognizes the Imperva block without rejecting a normal page with its script", () => {
    expect(
      isChallengePage(
        '<iframe src="/_Incapsula_Resource?x"><p>Request unsuccessful. Incapsula incident ID</p></iframe>',
      ),
    ).toBe(true);
    expect(
      isChallengePage(
        '<script src="/_Incapsula_Resource?x"></script><main>Licences</main>',
      ),
    ).toBe(false);
  });

  it("detects challenge shells but not product titles containing challenge words", () => {
    expect(
      isChallengePage("<title>Just a moment...</title><main>Checking</main>"),
    ).toBe(true);
    expect(
      isChallengePage(
        "<html><title>Attention required: the game</title><body>Résumé</body></html>",
      ),
    ).toBe(false);
    expect(
      isChallengePage("<title>Attention Required! | Cloudflare</title>"),
    ).toBe(true);
    expect(
      isChallengePage(
        '<meta name="anubis-challenge" content="1"><title>Anubis</title>',
      ),
    ).toBe(true);
  });
});

describe("flareSolverrChallengeSolver (défaut)", () => {
  beforeEach(() => {
    mockedRequestGet.mockReset();
    mockedCookiesFor.mockReset();
    mockedDownloadImages.mockReset();
    mockedTrawlScrape.mockReset();
    mockedTrawlScrape.mockResolvedValue({});
    setChallengeSolver(null);
  });

  afterEach(() => {
    setChallengeSolver(null);
  });

  it("delegates fetchHtml to flareSolverrRequestGet, options included", async () => {
    vi.stubEnv("TRAWL_URL", "");
    mockedRequestGet.mockResolvedValueOnce("<html/>");
    const controller = new AbortController();

    const body = await getChallengeSolver().fetchHtml("https://shop.test/p", {
      maxTimeoutMs: 12_000,
      signal: controller.signal,
    });

    expect(body).toBe("<html/>");
    expect(mockedRequestGet).toHaveBeenCalledWith("https://shop.test/p", {
      maxTimeoutMs: 12_000,
      signal: controller.signal,
    });
  });

  it("uses the native Trawl scrape endpoint before the FlareSolverr-compatible API", async () => {
    vi.stubEnv("TRAWL_URL", "http://trawl.test");
    mockedTrawlScrape.mockResolvedValueOnce({
      html: "<html>resolved</html>",
      statusCode: 200,
    });

    await expect(
      getChallengeSolver().fetchHtml("https://shop.test/p", {
        maxTimeoutMs: 12_000,
      }),
    ).resolves.toBe("<html>resolved</html>");

    expect(mockedTrawlScrape).toHaveBeenCalledWith("https://shop.test/p", {
      maxTimeoutMs: 12_000,
      requestTimeoutMs: 17_000,
      signal: undefined,
    });
    expect(mockedRequestGet).not.toHaveBeenCalled();
  });

  it("falls back to FlareSolverr when the native Trawl scrape is not usable", async () => {
    vi.stubEnv("TRAWL_URL", "http://trawl.test");
    mockedTrawlScrape.mockResolvedValueOnce({
      html: "<title>Just a moment...</title>",
      statusCode: 200,
    });
    mockedRequestGet.mockResolvedValueOnce("<html>resolved</html>");

    await expect(
      getChallengeSolver().fetchHtml("https://shop.test/p"),
    ).resolves.toBe("<html>resolved</html>");

    expect(mockedRequestGet).toHaveBeenCalledOnce();
  });

  it("delegates fetchCookies to flareSolverrCookiesFor", async () => {
    mockedCookiesFor.mockResolvedValueOnce({
      cookie: "cf_clearance=abc",
      userAgent: "Mozilla/5.0",
    });

    const cookies = await getChallengeSolver().fetchCookies(
      "https://shop.test/",
      { maxTimeoutMs: 5_000 },
    );

    expect(cookies).toEqual({
      cookie: "cf_clearance=abc",
      userAgent: "Mozilla/5.0",
    });
    expect(mockedCookiesFor).toHaveBeenCalledWith(
      "https://shop.test/",
      5_000,
      undefined,
    );
  });

  it("delegates fetchImage to the browser-side downloader", async () => {
    const buffer = Buffer.from("image");
    mockedDownloadImages.mockResolvedValueOnce([
      { url: "https://shop.test/cover.jpg", buffer, contentType: "image/jpeg" },
    ]);

    await expect(
      getChallengeSolver().fetchImage?.("https://shop.test/cover.jpg"),
    ).resolves.toEqual({ buffer, contentType: "image/jpeg" });
    expect(mockedDownloadImages).toHaveBeenCalledWith(
      "https://shop.test/cover.jpg",
      ["https://shop.test/cover.jpg"],
      undefined,
      undefined,
    );
  });
});

describe("setChallengeSolver", () => {
  afterEach(() => {
    setChallengeSolver(null);
  });

  it("swaps the active solver — a replacement touches only this wiring", async () => {
    const substitute: ChallengeSolver = {
      fetchHtml: vi.fn().mockResolvedValue("<byparr/>"),
      fetchCookies: vi.fn().mockResolvedValue(null),
    };
    setChallengeSolver(substitute);

    expect(getChallengeSolver()).toBe(substitute);
    expect(await getChallengeSolver().fetchHtml("https://shop.test/p")).toBe(
      "<byparr/>",
    );
    expect(mockedRequestGet).not.toHaveBeenCalled();
  });

  it("restores the FlareSolverr default on null", () => {
    setChallengeSolver({
      fetchHtml: vi.fn(),
      fetchCookies: vi.fn(),
    });
    setChallengeSolver(null);

    expect(getChallengeSolver()).toBe(flareSolverrChallengeSolver);
  });
});
