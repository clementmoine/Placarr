import axios from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("axios", () => ({ default: { post: vi.fn() } }));
vi.mock("@/core/enrich/media/imageBuffer", () => ({
  looksLikeImageBuffer: () => true,
}));

import {
  byparrConcurrency,
  flareSolverrDownloadImages,
  resetFlareResponseMemoForTests,
  flareSolverrRequestGet,
  flareSolverrRequestPost,
} from "./flareSolverr";

const mockedPost = vi.mocked(axios.post);

function setTestSolverUrl(url: string) {
  // TRAWL_URL (le .env local) prime sur BYPARR_URL : à neutraliser aussi.
  delete process.env.TRAWL_URL;
  process.env.BYPARR_URL = url;
  delete process.env.FLARESOLVERR_URL;
}

describe("flareSolverrDownloadImages", () => {
  beforeEach(() => {
    mockedPost.mockReset();
    setTestSolverUrl("http://flare.test");
  });

  it("decodes base64 image payloads from Byparr download responses", async () => {
    mockedPost.mockResolvedValue({
      data: {
        status: "ok",
        solution: {
          download: [
            {
              url: "https://cdn1.booknode.com/book_cover/1037/full/cover.jpg",
              mime_type: "image/jpeg",
              encoded_data: Buffer.from("jpeg-bytes").toString("base64"),
            },
          ],
        },
      },
    });

    const results = await flareSolverrDownloadImages("https://booknode.com/", [
      "https://cdn1.booknode.com/book_cover/1037/full/cover.jpg",
    ]);

    expect(results).toHaveLength(1);
    expect(results[0]?.buffer.toString()).toBe("jpeg-bytes");
    expect(mockedPost).toHaveBeenCalledWith(
      "http://flare.test/v1",
      expect.objectContaining({
        download: true,
        downloadUrls: [
          "https://cdn1.booknode.com/book_cover/1037/full/cover.jpg",
        ],
      }),
      expect.any(Object),
    );
  });
});

describe("flareSolverrRequestGet", () => {
  beforeEach(() => {
    mockedPost.mockReset();
    setTestSolverUrl("http://flare.test");
    delete process.env.TRAWL_MAX_TIMEOUT_MS;
    delete process.env.TRAWL_MAX_QUEUE_WAIT_MS;
    delete process.env.TRAWL_CONCURRENCY;
    delete process.env.BYPARR_MAX_TIMEOUT_MS;
    delete process.env.BYPARR_MAX_QUEUE_WAIT_MS;
    delete process.env.FLARESOLVERR_MAX_TIMEOUT_MS;
    delete process.env.FLARESOLVERR_MAX_QUEUE_WAIT_MS;
    delete process.env.BYPARR_CONCURRENCY;
    resetFlareResponseMemoForTests();
  });

  // 2026-12-04 : 13 requêtes navigateur sur 81 répétaient une URL demandée
  // quelques secondes plus tôt (passe métadonnées + passe prix d'un même job).
  it("shares one browser page between identical GETs, in flight or recent", async () => {
    mockedPost.mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      return {
        data: { status: "ok", solution: { status: 200, response: "<html/>" } },
      };
    });

    const [a, b] = await Promise.all([
      flareSolverrRequestGet("https://example.com/same"),
      flareSolverrRequestGet("https://example.com/same"),
    ]);
    const c = await flareSolverrRequestGet("https://example.com/same");
    await flareSolverrRequestGet("https://example.com/other");

    expect([a, b, c]).toEqual(["<html/>", "<html/>", "<html/>"]);
    expect(mockedPost).toHaveBeenCalledTimes(2);
  });

  it("an abort for the first caller does not fail a shared waiter", async () => {
    const first = new AbortController();
    mockedPost
      .mockImplementationOnce(async (_url, _body, config) => {
        await new Promise((resolve, reject) => {
          const signal = (config as { signal?: AbortSignal }).signal;
          signal?.addEventListener("abort", () => {
            const error = new Error("Aborted");
            error.name = "AbortError";
            reject(error);
          });
        });
        return { data: {} };
      })
      .mockResolvedValueOnce({
        data: { status: "ok", solution: { status: 200, response: "<ok/>" } },
      });

    const aborted = flareSolverrRequestGet("https://example.com/shared", {
      signal: first.signal,
    });
    const waiter = flareSolverrRequestGet("https://example.com/shared");
    await new Promise((resolve) => setTimeout(resolve, 5));
    first.abort();

    await expect(aborted).rejects.toThrow("Aborted");
    expect(await waiter).toBe("<ok/>");
  });

  it("does not remember a failed page", async () => {
    mockedPost
      .mockResolvedValueOnce({
        data: { status: "error", solution: { status: 500, response: "" } },
      })
      .mockResolvedValueOnce({
        data: { status: "ok", solution: { status: 200, response: "<ok/>" } },
      });

    expect(
      await flareSolverrRequestGet("https://example.com/flaky"),
    ).toBeNull();
    expect(await flareSolverrRequestGet("https://example.com/flaky")).toBe(
      "<ok/>",
    );
    expect(mockedPost).toHaveBeenCalledTimes(2);
  });

  it("does not cache an Imperva block returned with HTTP 200", async () => {
    const url = "https://example.com/licences";
    mockedPost
      .mockResolvedValueOnce({
        data: {
          solution: {
            status: 200,
            response:
              '<iframe src="/_Incapsula_Resource?x">Request unsuccessful</iframe>',
          },
        },
      })
      .mockResolvedValueOnce({
        data: { solution: { status: 200, response: "<main>Licences</main>" } },
      });

    expect(await flareSolverrRequestGet(url)).toBeNull();
    expect(await flareSolverrRequestGet(url)).toBe("<main>Licences</main>");
    expect(mockedPost).toHaveBeenCalledTimes(2);
  });

  it("asks Byparr not to load images, media and fonts for an HTML page", async () => {
    mockedPost.mockResolvedValue({
      data: { status: "ok", solution: { status: 200, response: "<html/>" } },
    });

    await flareSolverrRequestGet("https://example.com/page");

    expect(mockedPost).toHaveBeenCalledWith(
      "http://flare.test/v1",
      expect.objectContaining({ cmd: "request.get", blockMedia: true }),
      expect.anything(),
    );
  });

  it("caps the solve timeout it asks Byparr for", async () => {
    process.env.BYPARR_MAX_TIMEOUT_MS = "20000";
    mockedPost.mockResolvedValue({
      data: { status: "ok", solution: { status: 200, response: "<html/>" } },
    });

    await flareSolverrRequestGet("https://example.com/a");

    expect(mockedPost).toHaveBeenCalledWith(
      "http://flare.test/v1",
      expect.objectContaining({ maxTimeout: 20_000 }),
      expect.objectContaining({ timeout: 25_000 }),
    );
    delete process.env.BYPARR_MAX_TIMEOUT_MS;
  });

  it("skips the request when the queue wait exceeds the cap", async () => {
    process.env.BYPARR_MAX_QUEUE_WAIT_MS = "40";
    process.env.BYPARR_CONCURRENCY = "1";
    mockedPost.mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
      return {
        data: { status: "ok", solution: { status: 200, response: "<html/>" } },
      };
    });

    // The first call holds the single slot past the cap; the second waits
    // behind it and must give up instead of adding another solve.
    const [first, second] = await Promise.all([
      flareSolverrRequestGet("https://example.com/slow"),
      flareSolverrRequestGet("https://example.com/queued"),
    ]);

    expect(first).toBe("<html/>");
    expect(second).toBeNull();
    expect(mockedPost).toHaveBeenCalledTimes(1);
    delete process.env.BYPARR_MAX_QUEUE_WAIT_MS;
  });

  async function peakConcurrentPosts(calls: number): Promise<number> {
    let active = 0;
    let peak = 0;
    mockedPost.mockImplementation(async () => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 30));
      active--;
      return {
        data: {
          status: "ok",
          solution: { status: 200, response: "<html/>" },
        },
      };
    });
    await Promise.all(
      Array.from({ length: calls }, (_, index) =>
        flareSolverrRequestGet(`https://example.com/${index}`),
      ),
    );
    expect(mockedPost).toHaveBeenCalledTimes(calls);
    return peak;
  }

  // Byparr 3 ouvre une page par requête : 6 requêtes parallèles passent en
  // 17 s contre ~42 s en série (mesuré le 2026-12-04).
  it("runs Byparr requests in parallel up to BYPARR_CONCURRENCY", async () => {
    expect(await peakConcurrentPosts(5)).toBe(3);
  });

  it("serializes Byparr requests when BYPARR_CONCURRENCY=1", async () => {
    process.env.BYPARR_CONCURRENCY = "1";
    expect(await peakConcurrentPosts(3)).toBe(1);
  });

  it("reads BYPARR_CONCURRENCY, default 3", () => {
    expect(byparrConcurrency({})).toBe(3);
    expect(byparrConcurrency({ BYPARR_CONCURRENCY: "5" })).toBe(5);
    expect(byparrConcurrency({ BYPARR_CONCURRENCY: "0" })).toBe(3);
    expect(byparrConcurrency({ BYPARR_CONCURRENCY: "abc" })).toBe(3);
  });
});

describe("flareSolverrRequestPost", () => {
  beforeEach(() => {
    mockedPost.mockReset();
    setTestSolverUrl("http://flare.test");
    delete process.env.TRAWL_MAX_TIMEOUT_MS;
    delete process.env.TRAWL_MAX_QUEUE_WAIT_MS;
    delete process.env.TRAWL_CONCURRENCY;
    delete process.env.BYPARR_MAX_TIMEOUT_MS;
    delete process.env.BYPARR_MAX_QUEUE_WAIT_MS;
    delete process.env.FLARESOLVERR_MAX_TIMEOUT_MS;
    delete process.env.FLARESOLVERR_MAX_QUEUE_WAIT_MS;
  });

  it("preserves the form body and browser headers in the Byparr POST", async () => {
    mockedPost.mockResolvedValue({
      data: {
        status: "ok",
        solution: {
          status: 200,
          response: "<ul><li>Any Given Sunday</li></ul>",
        },
      },
    });

    await expect(
      flareSolverrRequestPost(
        "https://www.blu-ray.com/search/quicksearch.php",
        "section=bluraymovies&keyword=Any+Given+Sunday",
        {
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            "X-Requested-With": "XMLHttpRequest",
          },
          maxTimeoutMs: 12_000,
        },
      ),
    ).resolves.toBe("<ul><li>Any Given Sunday</li></ul>");

    expect(mockedPost).toHaveBeenCalledWith(
      "http://flare.test/v1",
      expect.objectContaining({
        cmd: "request.post",
        blockMedia: true,
        url: "https://www.blu-ray.com/search/quicksearch.php",
        postData: "section=bluraymovies&keyword=Any+Given+Sunday",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Requested-With": "XMLHttpRequest",
        },
        maxTimeout: 12_000,
      }),
      expect.objectContaining({ timeout: 17_000 }),
    );
  });
});
