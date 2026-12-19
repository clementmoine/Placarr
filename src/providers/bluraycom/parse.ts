import { textMatchKey } from "@/lib/text/fold";
import { load } from "cheerio";

import { elementLine, metaContent } from "@/providers/shared/jsonLdHtml";

const BLURAY_COM_BASE_URL = "https://www.blu-ray.com";

export type BluRayComProductReference = {
  productId: string;
  productUrl: string;
};

export type BluRayComSearchHit = BluRayComProductReference & {
  searchTitle: string;
};

export type BluRayComProduct = {
  productId: string;
  productUrl: string;
  title: string;
  frontUrl: string;
  backUrl?: string;
};

export function parseBluRayComProductUrl(
  value: string | undefined,
): BluRayComProductReference | null {
  if (!value) return null;
  try {
    const url = new URL(value, BLURAY_COM_BASE_URL);
    const productId = url.pathname.match(/^\/movies\/[^/]+\/(\d+)\/?$/)?.[1];
    if (
      url.protocol !== "https:" ||
      url.hostname !== "www.blu-ray.com" ||
      !productId
    ) {
      return null;
    }
    return { productId, productUrl: url.toString() };
  } catch {
    return null;
  }
}

function comparableTitle(value: string): string {
  return textMatchKey(value)
    .replace(/\b(?:blu ray|dvd|4k|uhd|3d)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function titleStartsWithQuery(candidate: string, query: string): boolean {
  const candidateKey = comparableTitle(candidate);
  const queryKey = comparableTitle(query);
  return (
    queryKey.length > 0 &&
    (candidateKey === queryKey || candidateKey.startsWith(`${queryKey} `))
  );
}

function searchUrls(html: string): string[] {
  const arraySource = html.match(
    /\bvar\s+urls\s*=\s*new Array\(([\s\S]*?)\)\s*;/i,
  )?.[1];
  if (!arraySource) return [];
  return [...arraySource.matchAll(/'([^']*)'/g)].map((match) => match[1]);
}

export function parseBluRayComSearch(
  html: string,
  query: string,
): BluRayComSearchHit | null {
  const urls = searchUrls(html);
  if (urls.length === 0) return null;

  const $ = load(html);
  for (const element of $('li[id^="match"]')) {
    const row = $(element);
    const rowId = row.attr("id")?.match(/^match(\d+)$/)?.[1];
    if (!rowId) continue;

    // Titre de la ligne, sans ses `<span>` (année, pays) ni ses images.
    const label = row.clone();
    label.find("span, img").remove();
    const searchTitle = elementLine(label);
    if (
      !searchTitle ||
      searchTitle.includes("/") ||
      !titleStartsWithQuery(searchTitle, query)
    ) {
      continue;
    }

    const hit = parseBluRayComProductUrl(urls[Number(rowId)]);
    if (!hit) continue;
    return { ...hit, searchTitle };
  }
  return null;
}

function productImageUrl(
  html: string,
  productId: string,
  side: "front" | "back",
): string | undefined {
  for (const match of html.matchAll(
    /https:\/\/images\d*\.static-bluray\.com\/movies\/covers\/(\d+)_(front|back)\.jpg(?:\?[^"'\s<>]*)?/gi,
  )) {
    if (match[1] !== productId || match[2]?.toLowerCase() !== side) continue;
    const url = new URL(match[0].split("?")[0]);
    return url.toString();
  }
  return undefined;
}

export function parseBluRayComProductPage(
  html: string,
  query: string,
  productUrl: string,
): BluRayComProduct | null {
  const expected = parseBluRayComProductUrl(productUrl);
  if (!expected) return null;

  const $ = load(html);
  const pageUrl =
    metaContent(html, "og:url") ??
    $('link[rel="canonical"]').first().attr("href");
  const page = parseBluRayComProductUrl(pageUrl);
  if (!page || page.productId !== expected.productId) return null;

  const title = metaContent(html, "og:title");
  if (!title || !titleStartsWithQuery(title, query)) return null;

  const frontUrl = productImageUrl(html, page.productId, "front");
  if (!frontUrl) return null;
  const backUrl = productImageUrl(html, page.productId, "back");

  return {
    productId: page.productId,
    productUrl: page.productUrl,
    title,
    frontUrl,
    ...(backUrl ? { backUrl } : {}),
  };
}
