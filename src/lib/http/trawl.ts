export {
  byparrConcurrency as trawlConcurrency,
  flareSolverrCookiesFor as trawlCookiesFor,
  flareSolverrDestroySession as trawlDestroySession,
  flareSolverrDownloadImages as trawlDownloadImages,
  flareSolverrRequestGet as trawlRequestGet,
  flareSolverrRequestPost as trawlRequestPost,
  fetchWithFlareSolverr as fetchWithTrawl,
  resetFlareResponseMemoForTests as resetTrawlResponseMemoForTests,
} from "@/lib/http/flareSolverr";

import { httpPost } from "@/lib/http/httpClient";
import { challengeSolverUrl } from "@/lib/http/challengeSolverUrl";

export type TrawlScrapeResult = {
  html?: unknown;
  statusCode?: unknown;
  url?: unknown;
};

export type TrawlScrapeOptions = {
  signal?: AbortSignal;
  maxTimeoutMs?: number;
  requestTimeoutMs?: number;
  solveEmbeddedCaptchas?: boolean;
};

const DEFAULT_TRAWL_URL = "http://127.0.0.1:8191";
const DEFAULT_TRAWL_MAX_TIMEOUT_MS = 60_000;
const DEFAULT_TRAWL_REQUEST_TIMEOUT_MS = 65_000;

export async function trawlScrapePage(
  url: string,
  options: TrawlScrapeOptions = {},
): Promise<TrawlScrapeResult> {
  const trawlUrl = challengeSolverUrl() ?? DEFAULT_TRAWL_URL;
  const maxTimeoutMs = options.maxTimeoutMs ?? DEFAULT_TRAWL_MAX_TIMEOUT_MS;
  const requestTimeoutMs =
    options.requestTimeoutMs ?? DEFAULT_TRAWL_REQUEST_TIMEOUT_MS;
  const response = await httpPost<TrawlScrapeResult>(
    `${trawlUrl.replace(/\/+$/, "")}/scrape`,
    {
      url,
      maxTimeout: maxTimeoutMs,
      solveEmbeddedCaptchas: options.solveEmbeddedCaptchas ?? false,
    },
    {
      signal: options.signal,
      timeout: requestTimeoutMs,
    },
  );
  return response.data;
}
