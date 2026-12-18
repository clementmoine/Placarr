import { load, type CheerioAPI } from "cheerio";

import { normalizeProductBarcode } from "@/core/identify/normalize";

/** Extract the primary EAN/GTIN from a PriceCharting product detail HTML page. */
export function parsePriceChartingBarcode(
  html: string | CheerioAPI,
): string | undefined {
  const $ = typeof html === "string" ? load(html) : html;
  const label = $("td")
    .filter((_, cell) => /^EAN\s*\/\s*GTIN:$/i.test($(cell).text().trim()))
    .first();
  const digits = /^[\d,\s]+/.exec(label.next("td").text().trim())?.[0];
  if (!digits) return undefined;

  const candidates = digits
    .split(",")
    .map((value) => normalizeProductBarcode(value))
    .filter((value): value is string => Boolean(value));

  return (
    candidates.find((value) => value.length === 13) ||
    candidates.find((value) => value.length === 12) ||
    candidates[0]
  );
}
