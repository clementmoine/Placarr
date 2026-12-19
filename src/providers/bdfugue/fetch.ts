import {
  barcodesEquivalent,
  normalizeProductBarcode,
} from "@/core/identify/normalize";
import { retailerProductMatchesBarcode } from "@/core/commerce/retailer/productUrl";
import { resolveRetailerProduct } from "@/core/commerce/retailer/productLookup";
import {
  absoluteUrlFromBase,
  cleanHtmlText,
  elementLine,
  firstSchemaStringValue,
  type JsonLdSchema,
  schemaOfType,
} from "@/providers/shared/jsonLdHtml";
import { type CheerioAPI, load } from "cheerio";

import { bdFugueSearchEvidence } from "./durableEvidence";
import { parseEuroPriceCents } from "@/lib/money/parsePrice";
import { browserHeaders } from "@/lib/http/userAgents";
import { createLog } from "@/lib/log";
import { fetchHtmlDocument } from "@/lib/http/htmlPage";
import { parseReleaseDate } from "@/lib/text/dates";

const bdFugueLog = createLog("BD Fugue");

const BDFUGUE_BASE_URL = "https://www.bdfugue.com";
const BDFUGUE_HEADERS = browserHeaders("html");

export type BdFugueSearchHit = {
  title: string;
  productUrl: string;
  barcode?: string;
  coverUrl?: string;
};

export type BdFugueCredit = {
  name: string;
  role?: string;
};

export type BdFugueProduct = {
  title: string;
  productUrl: string;
  barcode?: string;
  description?: string;
  coverUrl?: string;
  authors: BdFugueCredit[];
  publisher?: string;
  seriesName?: string;
  issueNumber?: string;
  pageCount?: number;
  genre?: string;
  binding?: string;
  releaseDate?: string;
  priceCents?: number;
  ratingValue?: number;
  ratingCount?: number;
};

export function bdfugueSearchUrl(query: string): string {
  const params = new URLSearchParams({ q: query.trim() });
  return `${BDFUGUE_BASE_URL}/catalogsearch/result/?${params.toString()}`;
}

/** Ligne de détail Magento : `.product-attribute-value` précédé de son libellé (« Pages : »). */
export function bdfugueAttributeValue(
  html: string | CheerioAPI,
  label: string,
): string | undefined {
  const $ = typeof html === "string" ? load(html) : html;
  const cell = attributeCell($, label);
  return cell.length ? elementLine(cell) : undefined;
}

function attributeCell($: CheerioAPI, label: string) {
  const wanted = attributeLabelKey(label);
  return $(".product-attribute-value")
    .filter((_, el) => attributeLabelKey($(el).prev().text()) === wanted)
    .first();
}

/**
 * Genres : la cellule « Genre(s) » mêle les rayons (`/bd/bd-polar`, `/manga/shonen-manga`)
 * aux sélections éditoriales (`/selections/…`) et saisonnières (`/noel/…/…`) ; seuls les
 * rayons sont des genres.
 */
function genreValue($: CheerioAPI): string | undefined {
  const cell = attributeCell($, "Genre(s)");
  if (!cell.length) return undefined;
  const links = cell.find("a[href]");
  if (!links.length) return elementLine(cell);
  const genres = links
    .toArray()
    .filter((el) => isShelfGenreUrl($(el).attr("href")))
    .map((el) => elementLine($(el)))
    .filter((name): name is string => Boolean(name));
  return genres.length ? [...new Set(genres)].join(", ") : undefined;
}

function isShelfGenreUrl(href?: string): boolean {
  const url = absoluteUrlFromBase(BDFUGUE_BASE_URL, href);
  if (!url?.startsWith(`${BDFUGUE_BASE_URL}/`)) return false;
  const segments = new URL(url).pathname.split("/").filter(Boolean);
  return segments.length === 2 && segments[0] !== "selections";
}

function attributeLabelKey(text: string): string {
  return text
    .replace(/\s*:\s*$/, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function firstAttributeValue(
  $: CheerioAPI,
  labels: readonly string[],
): string | undefined {
  for (const label of labels) {
    const value = bdfugueAttributeValue($, label);
    if (value) return value;
  }
  return undefined;
}

export function parseBdFugueCredits(raw?: string | null): BdFugueCredit[] {
  if (!raw) return [];
  const credits: BdFugueCredit[] = [];
  for (const part of raw.split(/\s*\/\s*/)) {
    const trimmed = cleanHtmlText(part);
    if (!trimmed) continue;
    const roleMatch = trimmed.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
    if (roleMatch) {
      credits.push({
        name: roleMatch[1].trim(),
        role: roleMatch[2].trim(),
      });
    } else {
      credits.push({ name: trimmed });
    }
  }
  return credits;
}

export function parseBdFugueFrenchDate(
  raw?: string | null,
): string | undefined {
  if (!raw) return undefined;
  const cleaned = cleanHtmlText(raw);
  if (!cleaned) return undefined;

  return parseReleaseDate(cleaned, ["fr"]) ?? cleaned;
}

function barcodeFromCoverUrl(url?: string | null): string | undefined {
  if (!url) return undefined;
  const match = url.match(/\/(\d{13})(?:_[^/]*)?\.(?:jpe?g|png|webp)/i);
  return normalizeProductBarcode(match?.[1]) || undefined;
}

function productSchema(html: string | CheerioAPI): JsonLdSchema | undefined {
  return schemaOfType(html, ["Product"]);
}

function isProductPage(html: string, finalUrl: string): boolean {
  if (productSchema(html)) return true;
  return !/catalogsearch\/result/i.test(finalUrl);
}

function isSeoBoilerplate(text: string): boolean {
  return /1ère Librairie|envois rapides/i.test(text);
}

function pageDescription($: CheerioAPI): string | undefined {
  const text = elementLine(
    $('[itemprop="description"], .description, .product.attribute.description')
      .filter((_, el) => el.tagName === "div" || el.tagName === "p")
      .first(),
  );
  if (!text || text.length < 40) return undefined;
  // Magento SEO boilerplate often embeds stars / « 1ère Librairie ».
  if (isSeoBoilerplate(text) && text.length < 180) return undefined;
  return text;
}

const PRODUCT_IMAGE =
  'img[src^="https://www.bdfugue.com/media/catalog/product/"]';

/** Tuile de résultat : le lien du `h3` et la jaquette de son plus proche conteneur. */
export function parseBdFugueSearchHits(
  html: string | CheerioAPI,
): BdFugueSearchHit[] {
  const $ = typeof html === "string" ? load(html) : html;
  const hits: BdFugueSearchHit[] = [];
  const seen = new Set<string>();

  $("h3 a[href]").each((_, el) => {
    const link = $(el);
    const productUrl = absoluteUrlFromBase(
      BDFUGUE_BASE_URL,
      link.attr("href")?.replace(/[?#].*$/, ""),
    );
    const title = elementLine(link);
    if (!productUrl || !title || seen.has(productUrl)) return;
    if (!productUrl.startsWith(`${BDFUGUE_BASE_URL}/`)) return;
    if (/catalogsearch|customer|checkout|wishlist|media\//i.test(productUrl)) {
      return;
    }
    const tile = link
      .parents()
      .filter((_, parent) => $(parent).find(PRODUCT_IMAGE).length > 0)
      .first();
    const coverUrl = tile.find(PRODUCT_IMAGE).first().attr("src");
    if (!coverUrl) return;
    seen.add(productUrl);
    hits.push({
      title,
      productUrl,
      barcode: barcodeFromCoverUrl(coverUrl),
      coverUrl,
    });
  });

  return hits;
}
export function parseBdFugueProductPage(
  html: string,
  sourceUrl: string,
): BdFugueProduct | null {
  const $ = load(html);
  const schema = productSchema($);
  const productUrl =
    absoluteUrlFromBase(BDFUGUE_BASE_URL, sourceUrl) || sourceUrl;

  const title =
    firstSchemaStringValue(schema?.name) ||
    elementLine($("h1").first()) ||
    cleanHtmlText(
      $("title")
        .first()
        .text()
        .replace(/\s*[|\-–—]\s*BDfugue.*$/i, ""),
    );
  if (!title) return null;

  const coverUrl = absoluteUrlFromBase(
    BDFUGUE_BASE_URL,
    firstSchemaStringValue(schema?.image) ||
      $(PRODUCT_IMAGE).first().attr("src"),
  );

  const barcode =
    normalizeProductBarcode(firstSchemaStringValue(schema?.gtin13)) ||
    normalizeProductBarcode(firstSchemaStringValue(schema?.sku)) ||
    normalizeProductBarcode(firstSchemaStringValue(schema?.productID)) ||
    normalizeProductBarcode(bdfugueAttributeValue($, "Référence")) ||
    barcodeFromCoverUrl(coverUrl);

  const authors = parseBdFugueCredits(
    firstAttributeValue($, ["Auteur(s)", "Auteurs"]),
  );

  const publisher = firstAttributeValue($, ["Éditeur", "Editeur"]);
  const seriesName = bdfugueAttributeValue($, "Série");
  const issueNumber = bdfugueAttributeValue($, "Tome");
  const genre = genreValue($);
  const binding = bdfugueAttributeValue($, "Reliure");
  const pageCountRaw = firstAttributeValue($, ["Pages", "Nombre de pages"]);
  const pageCount = pageCountRaw
    ? Number.parseInt(pageCountRaw.replace(/\D+/g, ""), 10)
    : undefined;

  const releaseDate = parseBdFugueFrenchDate(
    firstAttributeValue($, ["Parution", "Date de parution"]),
  );

  const offer =
    schema?.offers && typeof schema.offers === "object"
      ? (schema.offers as { price?: unknown })
      : undefined;
  const priceCents = parseEuroPriceCents(
    offer?.price as string | number | null | undefined,
  );

  const aggregate = schema?.aggregateRating as
    | {
        ratingValue?: unknown;
        reviewCount?: unknown;
        bestRating?: unknown;
      }
    | undefined;
  let ratingValue: number | undefined;
  const rawRating = Number.parseFloat(String(aggregate?.ratingValue ?? ""));
  const bestRating = Number.parseFloat(String(aggregate?.bestRating ?? "5"));
  if (Number.isFinite(rawRating) && rawRating > 0) {
    ratingValue =
      Number.isFinite(bestRating) && bestRating > 5
        ? Math.round((rawRating / bestRating) * 5 * 100) / 100
        : rawRating;
  }
  const ratingCount = Number.parseInt(String(aggregate?.reviewCount ?? ""), 10);

  const description =
    pageDescription($) ||
    (() => {
      const raw = firstSchemaStringValue(schema?.description);
      if (!raw || isSeoBoilerplate(raw)) return undefined;
      return raw;
    })();

  return {
    title,
    productUrl,
    barcode: barcode || undefined,
    description,
    coverUrl,
    authors,
    publisher,
    seriesName,
    issueNumber,
    pageCount:
      Number.isFinite(pageCount) && pageCount && pageCount > 0
        ? pageCount
        : undefined,
    genre,
    binding,
    releaseDate,
    priceCents,
    ratingValue,
    ratingCount:
      Number.isFinite(ratingCount) && ratingCount > 0 ? ratingCount : undefined,
  };
}

async function fetchBdFugueHtml(
  url: string,
  signal?: AbortSignal,
): Promise<{ html: string; finalUrl: string } | null> {
  return fetchHtmlDocument(url, {
    headers: BDFUGUE_HEADERS,
    timeoutMs: 20_000,
    flare: true,
    flareMaxTimeoutMs: 35_000,
    signal,
  });
}

export async function fetchBdFugueProduct(
  productUrl: string,
  options: { signal?: AbortSignal } = {},
): Promise<BdFugueProduct | null> {
  const absolute = absoluteUrlFromBase(BDFUGUE_BASE_URL, productUrl);
  if (!absolute) return null;
  const page = await fetchBdFugueHtml(absolute, options.signal);
  if (!page) return null;
  return parseBdFugueProductPage(page.html, page.finalUrl);
}

export async function searchBdFugueHits(
  query: string,
  options: { signal?: AbortSignal } = {},
): Promise<BdFugueSearchHit[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const searchUrl = bdfugueSearchUrl(trimmed);

  return bdFugueSearchEvidence.readOrSearch(searchUrl, bdFugueLog, async () => {
    const page = await fetchBdFugueHtml(searchUrl, options.signal);
    if (!page) return [];

    let hits: BdFugueSearchHit[];
    // Exact ISBN often redirects straight to the product page.
    if (isProductPage(page.html, page.finalUrl)) {
      const product = parseBdFugueProductPage(page.html, page.finalUrl);
      if (product?.title) {
        hits = [
          {
            title: product.title,
            productUrl: product.productUrl,
            barcode: product.barcode,
            coverUrl: product.coverUrl,
          },
        ];
      } else {
        hits = [];
      }
    } else {
      hits = parseBdFugueSearchHits(page.html);
    }

    return hits;
  });
}

export async function fetchBdFugueByBarcode(
  barcode: string,
  options: { signal?: AbortSignal } = {},
): Promise<BdFugueProduct | null> {
  const normalized = normalizeProductBarcode(barcode);
  if (!normalized) return null;

  const page = await fetchBdFugueHtml(
    bdfugueSearchUrl(normalized),
    options.signal,
  );
  if (!page) return null;

  if (isProductPage(page.html, page.finalUrl)) {
    const product = parseBdFugueProductPage(page.html, page.finalUrl);
    if (product && retailerProductMatchesBarcode(product, normalized))
      return product;
    return null;
  }

  const hits = parseBdFugueSearchHits(page.html);
  const preferred =
    hits.find(
      (hit) => hit.barcode && barcodesEquivalent(hit.barcode, normalized),
    ) || hits[0];
  if (!preferred) return null;

  const product = await fetchBdFugueProduct(preferred.productUrl, options);
  if (!product) return null;
  if (!retailerProductMatchesBarcode(product, normalized)) return null;
  return product;
}

export async function resolveBdFugueMetadata(input: {
  name?: string | null;
  barcode?: string | null;
  lookupQueries?: string[];
  signal?: AbortSignal;
}): Promise<BdFugueProduct | null> {
  return resolveRetailerProduct(input, {
    fetchByBarcode: fetchBdFugueByBarcode,
    searchHits: searchBdFugueHits,
    fetchProduct: fetchBdFugueProduct,
  });
}
