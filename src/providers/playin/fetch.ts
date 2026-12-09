import { fetchGetWithFlareFallback } from "@/lib/http/scrapeFetch";
import { decode as decodeHTMLEntities } from "html-entities";

import {
  barcodesEquivalent,
  normalizeProductBarcode,
} from "@/core/identify/normalize";
import {
  promotePlayInSearchEvidence,
  readPlayInSearchEvidence,
} from "./durableEvidence";
import {
  parsePlayInCardHits,
  parsePlayInCardPageHtml,
  playInCardSearchUrl,
  type PlayInCardHit,
  type PlayInCardPage,
} from "./tcgCards";
import { CHROME_USER_AGENT } from "@/lib/http/userAgents";
import { parseEuroPriceCents } from "@/lib/money/parsePrice";
import { SITE_URL as BASE_URL } from "./site";
import { logHttpFailure } from "@/lib/http/failureLog";

const BOARDGAME_CATALOGUE_PATH = "/fr/gamme/5/jeux-de-societe/catalogue";
const HEADERS = {
  "User-Agent": CHROME_USER_AGENT,
  Accept:
    "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
  "Accept-Language": "fr-FR,fr;q=0.9",
};

export interface PlayInSearchHit {
  url: string;
  productId?: string;
}

export interface PlayInProduct {
  title?: string;
  description?: string;
  imageUrl?: string;
  images?: string[];
  barcode?: string;
  reference?: string;
  priceCents?: number;
  productUrl: string;
  listingTitles?: string[];
}

type PlayInJsonLd = {
  name?: string;
  description?: string;
  image?: string;
  images?: string[];
  gtin?: string;
  sku?: string;
  priceCents?: number;
};

function normalizeGtin(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const digits = value.replace(/[^\d]/g, "");
  return digits || undefined;
}

function parseJsonLdProductNode(
  product: Record<string, unknown>,
): PlayInJsonLd {
  const offers = (product.offers as Record<string, unknown>) || {};
  const lowPriceRaw = offers.lowPrice ?? offers.price;
  const imageRaw = product.image;
  const images = Array.isArray(imageRaw)
    ? imageRaw.filter((entry): entry is string => typeof entry === "string")
    : typeof imageRaw === "string"
      ? [imageRaw]
      : [];

  const gtin =
    normalizeGtin(
      typeof product.gtin14 === "string"
        ? product.gtin14
        : typeof product.gtin13 === "string"
          ? product.gtin13
          : typeof product.gtin === "string"
            ? product.gtin
            : undefined,
    ) || undefined;

  return {
    name: typeof product.name === "string" ? product.name.trim() : undefined,
    description:
      typeof product.description === "string"
        ? product.description.trim()
        : undefined,
    image: images[0],
    images: images.length > 0 ? images : undefined,
    gtin,
    sku: typeof product.sku === "string" ? product.sku.trim() : undefined,
    priceCents: parseEuroPriceCents(lowPriceRaw),
  };
}

/** Parse schema.org Product JSON-LD from standard scripts or Next.js RSC payloads. */
export function parsePlayInProductJsonLd(html: string): PlayInJsonLd {
  for (const match of html.matchAll(
    /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    let data: unknown;
    try {
      data = JSON.parse(match[1].trim());
    } catch {
      continue;
    }
    const nodes = Array.isArray(data) ? data : [data];
    for (const node of nodes) {
      if (!node || typeof node !== "object") continue;
      const product = node as Record<string, unknown>;
      const type = product["@type"];
      const isProduct = Array.isArray(type)
        ? type.includes("Product")
        : type === "Product";
      if (!isProduct) continue;
      return parseJsonLdProductNode(product);
    }
  }

  const escapedMarker = '\\"@type\\":\\"Product\\"';
  const markerIndex = html.indexOf(escapedMarker);
  if (markerIndex === -1) return {};

  const chunk = html.slice(Math.max(0, markerIndex - 120), markerIndex + 3500);
  const name = chunk.match(/\\"name\\":\\"([^"\\]+)\\"/)?.[1];
  const description = chunk.match(/\\"description\\":\\"([^"\\]+)\\"/)?.[1];
  const gtin14 = chunk.match(/\\"gtin14\\":\\"(\d+)\\"/)?.[1];
  const gtin13 = chunk.match(/\\"gtin13\\":\\"(\d+)\\"/)?.[1];
  const sku = chunk.match(/\\"sku\\":\\"([^"\\]+)\\"/)?.[1];
  const priceRaw = chunk.match(/\\"price\\":(\d+(?:\.\d+)?)/)?.[1];
  const imageMatches = [
    ...chunk.matchAll(/\\"image\\":\[\\"([^"\\]+)\\"/g),
    ...chunk.matchAll(/\\"image\\":\\"([^"\\]+)\\"/g),
  ];
  const images = imageMatches
    .map((match) => match[1]?.trim())
    .filter((url): url is string => Boolean(url));

  return {
    name: name ? decodeHTMLEntities(name) : undefined,
    description: description ? decodeHTMLEntities(description) : undefined,
    image: images[0],
    images: images.length > 0 ? images : undefined,
    gtin: normalizeGtin(gtin14 || gtin13),
    sku,
    priceCents: parseEuroPriceCents(priceRaw),
  };
}

export function parsePlayInCatalogueHits(
  html: string,
  limit = 8,
): PlayInSearchHit[] {
  const seen = new Set<string>();
  const hits: PlayInSearchHit[] = [];

  const pushPath = (rawPath: string): boolean => {
    const path = rawPath.trim();
    const match = path.match(/\/fr\/produit\/(\d+)\/([^/?#]+)/i);
    if (!match) return false;
    const productId = match[1];
    if (seen.has(productId)) return false;
    seen.add(productId);
    hits.push({
      url: `${BASE_URL}${path.startsWith("/") ? path : `/${path}`}`,
      productId,
    });
    return hits.length >= limit;
  };

  for (const match of html.matchAll(
    /\\"url\\":\\"(\/fr\/produit\/\d+\/[^"\\]+)\\"/g,
  )) {
    if (pushPath(match[1])) return hits;
  }

  for (const match of html.matchAll(
    /"url"\s*:\s*"(\/fr\/produit\/\d+\/[^"\\]+)"/g,
  )) {
    if (pushPath(match[1])) return hits;
  }

  if (hits.length > 0) return hits;

  for (const match of html.matchAll(/href="(\/fr\/produit\/\d+\/[^"?#]+)"/gi)) {
    if (pushPath(match[1])) return hits;
  }

  return hits;
}

export function parsePlayInProductHtml(
  html: string,
  url: string,
): PlayInProduct {
  const jsonLd = parsePlayInProductJsonLd(html);
  const images = jsonLd.images ?? (jsonLd.image ? [jsonLd.image] : []);

  return {
    title: jsonLd.name,
    description: jsonLd.description,
    imageUrl: images[0],
    images: images.length > 0 ? images : undefined,
    barcode: jsonLd.gtin,
    reference: jsonLd.sku,
    priceCents: jsonLd.priceCents,
    productUrl: url,
    listingTitles: jsonLd.name ? [jsonLd.name] : undefined,
  };
}

/** Slug d'une fiche produit (« /fr/produit/514478/14-minutes » → « 14-minutes »). */
export function playInProductSlug(url: string): string | null {
  return url.match(/\/fr\/produit\/\d+\/([^/?#]+)/i)?.[1] ?? null;
}

export async function searchPlayInHits(
  query: string,
  _barcode?: string | null,
  limit = 8,
): Promise<PlayInSearchHit[]> {
  const cleanedQuery = query.trim();
  if (!cleanedQuery) return [];

  const searchUrl = `${BASE_URL}${BOARDGAME_CATALOGUE_PATH}?search=${encodeURIComponent(cleanedQuery)}`;
  const fromEvidence = await readPlayInSearchEvidence(searchUrl);
  if (fromEvidence) {
    console.info(`[Play-In] Search evidence hit for ${searchUrl}`);
    return fromEvidence.slice(0, limit);
  }

  try {
    const response = await fetchGetWithFlareFallback(searchUrl, {
      headers: HEADERS,
      timeout: 10_000,
    });
    const hits = parsePlayInCatalogueHits(response.data as string, limit);
    await promotePlayInSearchEvidence(searchUrl, hits);
    return hits;
  } catch (error) {
    logHttpFailure("[Play-In] Search failed", error);
    return [];
  }
}

export async function fetchPlayInProduct(url: string): Promise<PlayInProduct> {
  const response = await fetchGetWithFlareFallback(url, {
    headers: HEADERS,
    timeout: 10_000,
  });
  return parsePlayInProductHtml(response.data as string, url);
}

export type PlayInBarcodeHit = {
  title: string;
  imageUrl?: string | null;
  productUrl?: string | null;
  priceCents?: number | null;
};

export async function searchPlayInCardHits(
  query: string,
  limit = 8,
): Promise<PlayInCardHit[]> {
  const cleanedQuery = query.trim();
  if (!cleanedQuery) return [];

  const searchUrl = playInCardSearchUrl(cleanedQuery);
  const fromEvidence = await readPlayInSearchEvidence(searchUrl);
  if (fromEvidence) {
    console.info(`[Play-In] Card search evidence hit for ${searchUrl}`);
    return fromEvidence
      .map((hit) => {
        const match = hit.url.match(/\/fr\/carte\/(\d+)\//i);
        if (!match) return null;
        return {
          url: hit.url,
          productId: match[1],
        } satisfies PlayInCardHit;
      })
      .filter((hit): hit is PlayInCardHit => hit != null)
      .slice(0, limit);
  }

  try {
    const response = await fetchGetWithFlareFallback(searchUrl, {
      headers: HEADERS,
      timeout: 15_000,
    });
    const hits = parsePlayInCardHits(response.data as string, limit);
    await promotePlayInSearchEvidence(
      searchUrl,
      hits.map((hit) => ({ url: hit.url, productId: hit.productId })),
    );
    return hits;
  } catch (error) {
    console.error("[Play-In] Card search failed:", error);
    return [];
  }
}

export async function fetchPlayInCardPage(
  url: string,
): Promise<PlayInCardPage> {
  const response = await fetchGetWithFlareFallback(url, {
    headers: HEADERS,
    timeout: 15_000,
  });
  return parsePlayInCardPageHtml(response.data as string, url);
}

export async function fetchPlayInBarcodeProduct(
  barcode: string,
): Promise<PlayInBarcodeHit | null> {
  const normalizedBarcode = normalizeProductBarcode(barcode);
  if (!normalizedBarcode) return null;

  try {
    const hits = await searchPlayInHits(normalizedBarcode, null, 6);
    for (const hit of hits) {
      const product = await fetchPlayInProduct(hit.url);
      if (!product.title) continue;

      const resolvedBarcode = normalizeProductBarcode(product.barcode);
      if (
        resolvedBarcode &&
        barcodesEquivalent(resolvedBarcode, normalizedBarcode)
      ) {
        return {
          title: product.title,
          imageUrl: product.imageUrl || null,
          productUrl: product.productUrl || hit.url,
          priceCents: product.priceCents ?? null,
        };
      }
    }

    return null;
  } catch (error) {
    logHttpFailure("[Play-In] Barcode lookup failed", error);
    return null;
  }
}
