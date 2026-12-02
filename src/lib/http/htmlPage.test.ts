import { beforeEach, describe, expect, it, vi } from "vitest";

const httpGet = vi.fn();
const fetchGetWithFlareFallback = vi.fn();

vi.mock("@/lib/http/httpClient", () => ({
  httpGet: (...args: unknown[]) => httpGet(...args),
}));
vi.mock("@/lib/http/scrapeFetch", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/http/scrapeFetch")>()),
  fetchGetWithFlareFallback: (...args: unknown[]) =>
    fetchGetWithFlareFallback(...args),
}));

import { fetchHtmlDocument, fetchHtmlPage } from "./htmlPage";
import { SAFARI_USER_AGENT } from "./userAgents";

beforeEach(() => {
  httpGet.mockReset();
  fetchGetWithFlareFallback.mockReset();
});

describe("fetchHtmlPage", () => {
  it("envoie UA navigateur, Accept HTML et Referer, n'accepte que 200", async () => {
    httpGet.mockResolvedValue({ data: "<html>ok</html>" });
    const html = await fetchHtmlPage("https://a.test/p", {
      referer: "https://a.test/",
      acceptLanguage: "ja,en;q=0.8",
    });
    expect(html).toBe("<html>ok</html>");
    const [, opts] = httpGet.mock.calls[0]!;
    expect(opts.headers).toEqual({
      "User-Agent": SAFARI_USER_AGENT,
      Accept: "text/html,application/xhtml+xml",
      Referer: "https://a.test/",
      "Accept-Language": "ja,en;q=0.8",
    });
    expect(opts.validateStatus(200)).toBe(true);
    expect(opts.validateStatus(404)).toBe(false);
  });

  it("vide, trop court ou en erreur → null", async () => {
    httpGet.mockResolvedValueOnce({ data: "   " });
    expect(await fetchHtmlPage("https://a.test/1")).toBeNull();
    httpGet.mockResolvedValueOnce({ data: "<p>x</p>" });
    expect(await fetchHtmlPage("https://a.test/2", { minLength: 400 })).toBe(
      null,
    );
    httpGet.mockRejectedValueOnce(new Error("ECONNRESET"));
    expect(await fetchHtmlPage("https://a.test/3")).toBeNull();
  });

  it("laisse passer une annulation", async () => {
    const abort = new Error("Aborted");
    abort.name = "AbortError";
    httpGet.mockRejectedValueOnce(abort);
    await expect(fetchHtmlPage("https://a.test/")).rejects.toBe(abort);
  });

  it("décode un corps binaire en UTF-8", async () => {
    httpGet.mockResolvedValue({ data: Buffer.from("<p>é</p>") });
    expect(await fetchHtmlPage("https://a.test/")).toBe("<p>é</p>");
  });
});

describe("fetchHtmlDocument avec repli anti-bot", () => {
  it("garde l'URL finale et refuse un mur anti-bot", async () => {
    fetchGetWithFlareFallback.mockResolvedValueOnce({
      status: 200,
      data: "<html>fiche</html>",
      viaFlareSolverr: false,
      responseUrl: "https://a.test/final",
    });
    expect(
      await fetchHtmlDocument("https://a.test/start", { flare: true }),
    ).toEqual({ html: "<html>fiche</html>", finalUrl: "https://a.test/final" });

    fetchGetWithFlareFallback.mockResolvedValueOnce({
      status: 403,
      data: "<html>blocked</html>",
      viaFlareSolverr: false,
    });
    expect(
      await fetchHtmlDocument("https://a.test/x", { flare: true }),
    ).toBeNull();
    expect(httpGet).not.toHaveBeenCalled();
  });
});
