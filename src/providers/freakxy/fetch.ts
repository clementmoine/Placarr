import { fetchGetWithFlareFallback } from "@/lib/http/scrapeFetch";
import * as cheerio from "cheerio";
import type { CheerioAPI } from "cheerio";

import { cleanHtmlLine as cleanText } from "@/lib/text/html";

import { freakxySearchEvidence } from "./durableEvidence";
import { browserHeaders } from "@/lib/http/userAgents";
import { parseEuroPriceCents } from "@/lib/money/parsePrice";
import { createLog } from "@/lib/log";

const freakxyLog = createLog("Freakxy");

export interface FreakxyProduct {
  name: string;
  coverUrl?: string | null;
  /**
   * Magento final price in EUR cents when the listing exposes it.
   * Aliased as {@link priceNew} for `NamedListing` / barcode slots.
   */
  priceCents?: number | null;
  priceNew?: number;
  /** Product fiche URL when the search hit links to one. */
  sourceUrl?: string | null;
  productUrl?: string;
}

const HEADERS = browserHeaders("html");

const REQUEST_TIMEOUT_MS = 15000;

export function freakxySearchUrl(barcode: string): string {
  const cleaned = barcode.replace(/[^\d]/g, "").trim();
  return `https://www.freakxy.fr/catalogsearch/result/?q=${encodeURIComponent(cleaned)}`;
}

/** Magento `data-price-amount` (EUR) or visible `.price` text → cents. */
export function parseFreakxyPriceCents(
  block: string | ReturnType<CheerioAPI>,
): number | null {
  const node = typeof block === "string" ? cheerio.load(block).root() : block;
  const dataAmount = node
    .find("[data-price-amount]")
    .first()
    .attr("data-price-amount");
  const priceText = node.find(".price").first().text();
  return (
    parseEuroPriceCents(
      dataAmount && /^\d+(?:\.\d+)?$/.test(dataAmount)
        ? Number(dataAmount)
        : undefined,
    ) ??
    parseEuroPriceCents(priceText || undefined) ??
    null
  );
}

function freakxyAbsoluteUrl(href: string | null | undefined): string | null {
  const raw = href?.trim();
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) return raw.split(/[?#]/)[0] || raw;
  if (raw.startsWith("/")) {
    return `https://www.freakxy.fr${raw.split(/[?#]/)[0]}`;
  }
  return null;
}

/** Parse Magento product-item blocks into typed SearchYield hits. */
export function parseFreakxySearchHits(html: string): FreakxyProduct[] {
  if (
    html.includes("Votre recherche n'a retourné aucun résultat") ||
    html.includes("Your search returned no results") ||
    html.includes("notice message info")
  ) {
    return [];
  }

  const $ = cheerio.load(html);
  const results: FreakxyProduct[] = [];
  $("li.product-item").each((_, element) => {
    const item = $(element);
    const link = item.find("a.product-item-link").first();
    const title = cleanText(link.text());
    if (!title) return;
    const coverUrl =
      item.find("img.product-image-photo[src]").first().attr("src")?.trim() ||
      item.find("img[src]").first().attr("src")?.trim() ||
      null;
    const priceCents = parseFreakxyPriceCents(item);
    const sourceUrl = freakxyAbsoluteUrl(link.attr("href"));
    results.push({
      name: title,
      coverUrl,
      ...(priceCents != null ? { priceCents, priceNew: priceCents } : {}),
      ...(sourceUrl ? { sourceUrl, productUrl: sourceUrl } : {}),
    });
  });
  return results;
}

export async function fetchFromFreakxy(
  barcode: string,
): Promise<FreakxyProduct[]> {
  const cleanedBarcode = barcode.replace(/[^\d]/g, "").trim();
  if (!cleanedBarcode) return [];

  const url = freakxySearchUrl(cleanedBarcode);
  freakxyLog.info(`Querying search: ${url}`);

  return freakxySearchEvidence.readOrSearch(url, freakxyLog, async () => {
    try {
      const res = await fetchGetWithFlareFallback(url, {
        headers: HEADERS,
        timeout: REQUEST_TIMEOUT_MS,
      });
      const html = String(res.data ?? "");
      const results = parseFreakxySearchHits(html);
      if (results.length === 0) {
        freakxyLog.info(
          `Search returned no results for barcode: ${cleanedBarcode}`,
        );
      }
      return results;
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.toLowerCase().includes("timeout")) {
        throw error instanceof Error ? error : new Error(message);
      }
      freakxyLog.error(`Error querying barcode ${cleanedBarcode}:`, message);
      return [];
    }
  });
}
