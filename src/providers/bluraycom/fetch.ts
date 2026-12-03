import {
  fetchPostTextWithFlareFallback,
  fetchTextWithFlareFallback,
} from "@/lib/http/scrapeFetch";
import { CHROME_USER_AGENT } from "@/lib/http/userAgents";

import {
  parseBluRayComProductPage,
  parseBluRayComProductUrl,
  parseBluRayComSearch,
  type BluRayComProduct,
} from "./parse";

export const BLURAY_COM_BASE_URL = "https://www.blu-ray.com";
const QUICKSEARCH_URL = `${BLURAY_COM_BASE_URL}/search/quicksearch.php`;
const QUICKSEARCH_HEADERS = {
  "User-Agent": CHROME_USER_AGENT,
  Accept:
    "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9",
  "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
  "X-Requested-With": "XMLHttpRequest",
  Referer: `${BLURAY_COM_BASE_URL}/`,
};

export type BluRayComSection = "bluraymovies" | "dvdmovies" | "4k";

export function sectionForBluRayComPlatform(
  platform?: string | null,
): BluRayComSection {
  const key = (platform ?? "").toLowerCase();
  if (key.includes("dvd")) return "dvdmovies";
  if (key.includes("4k") || key.includes("uhd")) return "4k";
  return "bluraymovies";
}

export async function fetchBluRayComByTitle(
  title: string,
  platform?: string | null,
  signal?: AbortSignal,
): Promise<BluRayComProduct | null> {
  const query = title.trim();
  if (!query) return null;

  const searchBody = new URLSearchParams({
    section: sectionForBluRayComPlatform(platform),
    userid: "-1",
    country: "US",
    keyword: query,
  }).toString();
  const searchHtml = await fetchPostTextWithFlareFallback(
    QUICKSEARCH_URL,
    searchBody,
    {
      headers: QUICKSEARCH_HEADERS,
      signal,
      timeout: 12_000,
    },
  );
  if (!searchHtml) return null;

  const hit = parseBluRayComSearch(searchHtml, query);
  if (!hit || !parseBluRayComProductUrl(hit.productUrl)) return null;

  const detailHtml = await fetchTextWithFlareFallback(hit.productUrl, {
    signal,
    timeout: 12_000,
  });
  return detailHtml
    ? parseBluRayComProductPage(detailHtml, query, hit.productUrl)
    : null;
}
