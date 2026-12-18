import { load, type CheerioAPI } from "cheerio";

import { responseBodyText } from "@/lib/http/bodyText";
import { fetchGetWithFlareFallback } from "@/lib/http/scrapeFetch";

import {
  barcodesEquivalent,
  normalizeProductBarcode,
} from "@/core/identify/normalize";
import { espritJeuSearchEvidence } from "./durableEvidence";
import {
  absoluteUrlFromBase,
  elementLine,
  firstSchemaStringValue,
  type JsonLdSchema,
  metaContent as parseMetaContent,
  schemaOfType,
} from "@/providers/shared/jsonLdHtml";
import { parseEuroPriceCents } from "@/lib/money/parsePrice";
import { browserHeaders } from "@/lib/http/userAgents";
import { SITE_URL as BASE_URL } from "./site";
import { logHttpFailure } from "@/lib/http/failureLog";
import { createLog } from "@/lib/log";

const espritJeuLog = createLog("Esprit Jeu");

const HEADERS = browserHeaders("html");

export interface EspritJeuSearchHit {
  url: string;
  title?: string;
}

export interface EspritJeuProduct {
  title?: string;
  description?: string;
  imageUrl?: string;
  images?: string[];
  barcode?: string;
  priceCents?: number;
  productUrl: string;
  listingTitles?: string[];
}

/** Tuiles de produits suggérés : leurs prix et images ne sont pas la fiche. */
const SUGGESTED_TILE = ".product_box";

function ownPriceCents($: CheerioAPI): number | undefined {
  const box = $(".bp_prix")
    .toArray()
    .find((node) => !$(node).closest(SUGGESTED_TILE).length);
  return box ? parseEuroPriceCents(elementLine($(box))) : undefined;
}

function cleanEspritJeuTitle(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  return (
    raw
      .replace(/\s*-\s*Jeux de soci[ée]t[ée].*$/i, "")
      .replace(/\s*-\s*Acheter sur Espritjeu\.com.*$/i, "")
      .trim() || undefined
  );
}

const GALLERY_IMAGE =
  /^https:\/\/www\.espritjeu\.com\/upload\/image\/[^"'\s]+-grande\.(?:jpe?g|png)(?:\?\S*)?$/i;

/** Galerie de la fiche : liens vers les images « -grande », hors suggestions. */
export function parseEspritJeuProductImages(
  html: string | CheerioAPI,
): string[] {
  const $ = typeof html === "string" ? load(html) : html;
  const seen = new Set<string>();
  const images: string[] = [];

  for (const node of $("a[href]").toArray()) {
    const link = $(node);
    if (link.closest(SUGGESTED_TILE).length) continue;
    const url = link.attr("href") ?? "";
    if (!GALLERY_IMAGE.test(url)) continue;
    if (/offre-|happy-weeks|banner|promo/i.test(url)) continue;
    const key = url.split("?")[0]?.toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    images.push(url);
  }

  return images;
}

export function parseEspritJeuSearchHits(
  html: string,
  limit = 8,
): EspritJeuSearchHit[] {
  const $ = load(html);
  const seen = new Set<string>();
  const hits: EspritJeuSearchHit[] = [];

  for (const node of $(".bp_designation a[href]").toArray()) {
    const link = $(node);
    const url = absoluteUrlFromBase(BASE_URL, link.attr("href"));
    if (!url || !/\.html(?:$|[?#])/.test(url)) continue;
    const key = url.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    hits.push({ url, title: elementLine(link) });
    if (hits.length >= limit) break;
  }

  return hits;
}

function schemaImages(product?: JsonLdSchema): string[] {
  const raw = product?.image;
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  return list
    .map((entry) => firstSchemaStringValue(entry))
    .filter((url): url is string => Boolean(url));
}

function schemaOffer(product?: JsonLdSchema): JsonLdSchema | undefined {
  const offers = product?.offers;
  const first = Array.isArray(offers) ? offers[0] : offers;
  return first && typeof first === "object"
    ? (first as JsonLdSchema)
    : undefined;
}

export function parseEspritJeuProductHtml(
  html: string,
  url: string,
): EspritJeuProduct {
  const $ = load(html);
  // Fiche simple : `Product` ; fiche à déclinaisons (puzzles) : `ProductGroup`.
  const product = schemaOfType($, ["Product", "ProductGroup"]);
  const schemaImageList = schemaImages(product);
  const images = schemaImageList.length
    ? schemaImageList
    : parseEspritJeuProductImages($);

  const title =
    firstSchemaStringValue(product?.name) ||
    cleanEspritJeuTitle(elementLine($('span[itemprop="name"]').first())) ||
    cleanEspritJeuTitle(parseMetaContent(html, "og:title")) ||
    undefined;

  const barcodeRaw =
    firstSchemaStringValue(product?.gtin13) ||
    $('[itemprop="gtin13"]').first().attr("content");

  // Prix de l'offre, puis celui que la page déclare, puis son propre bloc :
  // jamais le premier `bp_prix` venu, qui est souvent une suggestion.
  const priceCents =
    parseEuroPriceCents(schemaOffer(product)?.price) ??
    parseEuroPriceCents(parseMetaContent(html, "product:price:amount")) ??
    ownPriceCents($);

  return {
    title,
    description:
      firstSchemaStringValue(product?.description) ||
      parseMetaContent(html, "og:description") ||
      parseMetaContent(html, "description"),
    imageUrl: images[0] || parseMetaContent(html, "og:image"),
    images: images.length > 0 ? images : undefined,
    barcode: barcodeRaw?.replace(/[^\d]/g, "") || undefined,
    priceCents,
    productUrl: url,
    listingTitles: title ? [title] : undefined,
  };
}

/** Pages servies en ISO-8859-1 : décodées en Windows-1252, pas en UTF-8. */
async function fetchEspritJeuHtml(url: string): Promise<string> {
  const response = await fetchGetWithFlareFallback(url, {
    headers: HEADERS,
    responseType: "arraybuffer",
    transformResponse: [(data) => data],
    timeout: 10_000,
  });
  return responseBodyText(response.data, "windows-1252");
}

export async function searchEspritJeuHits(
  query: string,
  barcode?: string | null,
  limit = 8,
): Promise<EspritJeuSearchHit[]> {
  const cleanedQuery = query.trim();
  const normalizedBarcode = normalizeProductBarcode(barcode);
  const searchTerm = normalizedBarcode || cleanedQuery;
  if (!searchTerm) return [];

  const searchUrl = `${BASE_URL}/dhtml/resultat_recherche.php?keywords=${encodeURIComponent(searchTerm)}`;
  const found = await espritJeuSearchEvidence.readOrSearch(
    searchUrl,
    espritJeuLog,
    async () => {
      try {
        return parseEspritJeuSearchHits(
          await fetchEspritJeuHtml(searchUrl),
          limit,
        );
      } catch (error) {
        logHttpFailure("[Esprit Jeu] Search failed", error);
        return [];
      }
    },
  );
  return found.slice(0, limit);
}

export async function fetchEspritJeuProduct(
  url: string,
): Promise<EspritJeuProduct> {
  return parseEspritJeuProductHtml(await fetchEspritJeuHtml(url), url);
}

export type EspritJeuBarcodeHit = {
  title: string;
  imageUrl?: string | null;
  productUrl?: string | null;
  priceCents?: number | null;
};

export async function fetchEspritJeuBarcodeProduct(
  barcode: string,
): Promise<EspritJeuBarcodeHit | null> {
  const normalizedBarcode = normalizeProductBarcode(barcode);
  if (!normalizedBarcode) return null;

  try {
    const hits = await searchEspritJeuHits("", normalizedBarcode, 4);
    for (const hit of hits) {
      const product = await fetchEspritJeuProduct(hit.url);
      if (!product.title) continue;

      const resolvedBarcode = normalizeProductBarcode(product.barcode);
      if (
        resolvedBarcode &&
        !barcodesEquivalent(resolvedBarcode, normalizedBarcode)
      ) {
        continue;
      }

      return {
        title: product.title,
        imageUrl: product.imageUrl || null,
        productUrl: product.productUrl || hit.url,
        priceCents: product.priceCents ?? null,
      };
    }

    return null;
  } catch (error) {
    logHttpFailure("[Esprit Jeu] Barcode lookup failed", error);
    return null;
  }
}
