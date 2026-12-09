import { httpGet, type JsonObject } from "@/lib/http/httpClient";

import { fetchGetWithFlareFallback } from "@/lib/http/scrapeFetch";

import {
  barcodesEquivalent,
  normalizeProductBarcode,
} from "@/core/identify/normalize";
import { retailerCatalogBarcodeGate } from "@/core/commerce/retailer/productUrl";

import type { ShopifyProduct, ShopifyRetailerConfig } from "./types";
import {
  promoteShopifySearchEvidence,
  readShopifySearchEvidence,
} from "./durableEvidence";
import { cleanHtmlLine as stripHtml } from "@/lib/text/html";
import { browserHeaders } from "@/lib/http/userAgents";
import { logHttpFailure } from "@/lib/http/failureLog";
import { createLog } from "@/lib/log";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

const HTML_HEADERS = browserHeaders("html");

const JSON_HEADERS = browserHeaders("json");

/**
 * Liens `/products/…` d'une page de recherche HTML, dédupliqués dans l'ordre.
 * La page porte aussi des liens du gabarit du site (carte cadeau, produits mis
 * en avant) : {@link fetchShopifySearchHandles} les retire, et l'appelant
 * confirme toujours par code-barres ou par titre.
 */
export function extractProductHandles(html: string): string[] {
  const handles: string[] = [];
  const seen = new Set<string>();
  for (const match of html.matchAll(/\/products\/([a-z0-9][a-z0-9_-]*)/gi)) {
    const handle = match[1];
    if (seen.has(handle)) continue;
    seen.add(handle);
    handles.push(handle);
  }
  return handles;
}

type ShopifyVariant = { barcode?: string | null; price?: string | null };
type ShopifyJsonProduct = {
  title?: string;
  handle?: string;
  body_html?: string;
  vendor?: string;
  image?: { src?: string } | null;
  images?: Array<{ src?: string }>;
  variants?: ShopifyVariant[];
};

function priceToCents(price?: string | null): number | undefined {
  if (!price) return undefined;
  const value = Number.parseFloat(String(price).replace(",", "."));
  return Number.isFinite(value) ? Math.round(value * 100) : undefined;
}

/**
 * Pick the variant whose barcode matches the scanned EAN (so the right edition's
 * price/barcode is used); fall back to the first variant otherwise.
 */
function pickVariant(
  variants: ShopifyVariant[] | undefined,
  barcode?: string | null,
): ShopifyVariant | undefined {
  if (!variants || variants.length === 0) return undefined;
  const normalized = normalizeProductBarcode(barcode);
  if (normalized) {
    const exact = variants.find((variant) =>
      barcodesEquivalent(variant.barcode, normalized),
    );
    if (exact) return exact;
  }
  return variants[0];
}

function mapShopifyJsonProduct(
  config: ShopifyRetailerConfig,
  product: ShopifyJsonProduct,
  barcode?: string | null,
): ShopifyProduct | null {
  if (!product?.title || !product.handle) return null;
  const variant = pickVariant(product.variants, barcode);
  const cover = product.image?.src || product.images?.[0]?.src || undefined;
  const gallery = (product.images || [])
    .map((image) => image?.src)
    .filter((src): src is string => Boolean(src) && src !== cover);

  return {
    title: product.title.trim(),
    description: stripHtml(product.body_html),
    imageUrl: cover ? cover.split("?")[0] : undefined,
    galleryImages: gallery.map((src) => src.split("?")[0]),
    barcode: normalizeProductBarcode(variant?.barcode) || undefined,
    manufacturer: product.vendor?.trim() || undefined,
    priceCents: priceToCents(variant?.price),
    productUrl: `${config.baseUrl}/products/${product.handle}`,
    source: config.id,
  };
}

/** La boutique refuse pour cadence (HTTP 429). */
export class ShopifyRateLimitedError extends Error {
  constructor(shopId: string) {
    super(`${shopId} : cadence refusée (429)`);
    this.name = "ShopifyRateLimitedError";
  }
}

export async function fetchShopifyProductByHandle(
  config: ShopifyRetailerConfig,
  handle: string,
  barcode?: string | null,
): Promise<ShopifyProduct | null> {
  // La vitrine d'une boutique limite comme un site (429 en rafale) : même
  // cadence que les pages, pas celle d'une API.
  const response = await httpGet<JsonObject>(
    `${config.baseUrl}/products/${handle}.json`,
    {
      headers: JSON_HEADERS,
      timeout: 12000,
      hostProfile: "scrape",
      validateStatus: (status) => status >= 200 && status < 500,
    },
  );
  if (response.status === 429) throw new ShopifyRateLimitedError(config.id);
  const product = response.data?.product as ShopifyJsonProduct | undefined;
  if (!product) return null;
  return mapShopifyJsonProduct(config, product, barcode);
}

// How many distinct search-result handles to inspect before giving up — enough
// to skip the header/footer non-result links, few enough to stay cheap.
const DEFAULT_HANDLE_CANDIDATES = 5;

/** Recherche prédictive : champs interrogés selon ce qu'on cherche. */
const SUGGEST_NAME_FIELDS =
  "title,product_type,vendor,variants.barcode,variants.sku";
const SUGGEST_CODE_FIELDS = "variants.barcode,variants.sku";
const SUGGEST_LIMIT = 10;

/**
 * Handles de la recherche prédictive JSON (`/search/suggest.json`), standard
 * sur toute boutique Shopify : les vrais résultats, sans gabarit, en une
 * requête légère. `null` quand la boutique ne la sert pas.
 */
async function searchSuggestHandles(
  config: ShopifyRetailerConfig,
  searchValue: string,
  byCode: boolean,
): Promise<string[] | null> {
  const response = await httpGet<JsonObject>(
    `${config.baseUrl}/search/suggest.json`,
    {
      headers: JSON_HEADERS,
      timeout: 12000,
      hostProfile: "scrape",
      validateStatus: () => true,
      params: {
        q: searchValue,
        "resources[type]": "product",
        "resources[limit]": SUGGEST_LIMIT,
        "resources[options][fields]": byCode
          ? SUGGEST_CODE_FIELDS
          : SUGGEST_NAME_FIELDS,
      },
    },
  );
  const products = (
    response.data as
      | { resources?: { results?: { products?: Array<{ handle?: string }> } } }
      | undefined
  )?.resources?.results?.products;
  if (response.status !== 200 || !Array.isArray(products)) return null;
  return products
    .map((product) => product.handle?.trim() ?? "")
    .filter((handle) => /^[a-z0-9][a-z0-9_-]*$/i.test(handle));
}

const CHROME_HANDLES_TTL_MS = 12 * 60 * 60 * 1000;
const chromeHandlesByShop = new Map<
  string,
  { at: number; handles: Set<string> }
>();

export function resetShopifyChromeHandlesForTests(): void {
  chromeHandlesByShop.clear();
}

async function fetchSearchPageHandles(
  config: ShopifyRetailerConfig,
  searchValue: string,
): Promise<string[]> {
  const url = new URL("/search", config.baseUrl);
  url.searchParams.set("q", searchValue);
  url.searchParams.set("type", "product");
  const response = await fetchGetWithFlareFallback(url.toString(), {
    headers: HTML_HEADERS,
    timeout: 12000,
    validateStatus: (status) => status >= 200 && status < 500,
  });
  return typeof response.data === "string"
    ? extractProductHandles(response.data)
    : [];
}

/**
 * Liens produits du gabarit du site : ceux d'une recherche vide. Lus une fois
 * par boutique et par période, puis retirés de chaque page de résultats.
 */
async function shopChromeHandles(
  config: ShopifyRetailerConfig,
): Promise<Set<string>> {
  const cached = chromeHandlesByShop.get(config.id);
  if (cached && Date.now() - cached.at < CHROME_HANDLES_TTL_MS) {
    return cached.handles;
  }
  const handles = new Set(await fetchSearchPageHandles(config, ""));
  chromeHandlesByShop.set(config.id, { at: Date.now(), handles });
  return handles;
}

export async function fetchShopifySearchHandles(
  config: ShopifyRetailerConfig,
  query: string,
  barcode?: string | null,
): Promise<string[]> {
  const searchValue = (barcode || query).trim();
  if (!searchValue) return [];

  const normalizedBarcode = normalizeProductBarcode(barcode);
  const url = new URL("/search", config.baseUrl);
  url.searchParams.set("q", searchValue);
  url.searchParams.set("type", "product");
  const searchUrl = url.toString();

  const fromEvidence = await readShopifySearchEvidence(config.id, searchUrl);
  if (fromEvidence) {
    rawLog.info(`[${config.label}] Search evidence hit for ${searchUrl}`);
    const handles = [...fromEvidence.handles];
    if (normalizedBarcode) {
      handles.sort(
        (a, b) =>
          (b.includes(normalizedBarcode) ? 1 : 0) -
          (a.includes(normalizedBarcode) ? 1 : 0),
      );
    }
    return handles;
  }

  // Recherche prédictive d'abord : sa réponse fait foi (vide = absent). La
  // page HTML ne sert que si la boutique ne sert pas cette recherche, ou si
  // elle déclare que sa page trouve les codes-barres que la prédictive ignore.
  const suggested = await searchSuggestHandles(
    config,
    searchValue,
    Boolean(normalizedBarcode),
  );
  const pageFindsMore =
    Boolean(normalizedBarcode) && config.searchPageFindsBarcodes === true;
  let handles: string[];
  // La recherche prédictive fait foi : sa réponse vide est une vraie réponse.
  let answeredEmpty = false;
  if (suggested && (suggested.length > 0 || !pageFindsMore)) {
    handles = suggested;
    answeredEmpty = true;
  } else {
    const chrome = await shopChromeHandles(config);
    handles = (await fetchSearchPageHandles(config, searchValue)).filter(
      (handle) => !chrome.has(handle),
    );
  }
  if (normalizedBarcode) {
    handles.sort(
      (a, b) =>
        (b.includes(normalizedBarcode) ? 1 : 0) -
        (a.includes(normalizedBarcode) ? 1 : 0),
    );
  }
  await promoteShopifySearchEvidence(
    config.id,
    searchUrl,
    { handles },
    { answeredEmpty },
  );
  return handles;
}

export async function searchShopifyHits(
  config: ShopifyRetailerConfig,
  query: string,
  barcode?: string | null,
  hitLimit = DEFAULT_HANDLE_CANDIDATES,
  /** Handles à charger ; les autres ne coûtent pas de requête. */
  worthOpening?: (handle: string) => boolean,
): Promise<ShopifyProduct[]> {
  const handles = await fetchShopifySearchHandles(config, query, barcode);
  const products: ShopifyProduct[] = [];
  const opened = worthOpening ? handles.filter(worthOpening) : handles;

  for (const handle of opened.slice(0, hitLimit)) {
    try {
      const product = await fetchShopifyProductByHandle(
        config,
        handle,
        barcode,
      );
      if (product) products.push(product);
    } catch (error) {
      // La boutique limite (429) : insister ne ferait que prolonger le refus.
      if (error instanceof ShopifyRateLimitedError) break;
      throw error;
    }
  }

  return products;
}

export async function searchShopifyProduct(
  config: ShopifyRetailerConfig,
  query: string,
  barcode?: string | null,
): Promise<ShopifyProduct | null> {
  const normalizedBarcode = normalizeProductBarcode(barcode);
  const hits = await searchShopifyHits(
    config,
    query,
    barcode,
    DEFAULT_HANDLE_CANDIDATES,
  );

  if (normalizedBarcode) {
    return (
      hits.find((product) =>
        barcodesEquivalent(product.barcode, normalizedBarcode),
      ) ?? null
    );
  }

  return hits[0] ?? null;
}

export type ShopifyBarcodeHit = {
  title: string;
  imageUrl?: string | null;
  productUrl?: string | null;
  priceCents?: number | null;
};

export async function fetchShopifyBarcodeProduct(
  config: ShopifyRetailerConfig,
  barcode: string,
): Promise<ShopifyBarcodeHit | null> {
  const normalizedBarcode = normalizeProductBarcode(barcode);
  if (!normalizedBarcode) return null;

  try {
    const product = await searchShopifyProduct(config, "", normalizedBarcode);
    if (!product?.title) return null;
    const gate = retailerCatalogBarcodeGate({
      productUrl: product.productUrl,
      productBarcode: product.barcode,
      itemBarcode: normalizedBarcode,
    });
    if (!gate.catalogBarcodeConfirmed || gate.barcodeContradicted) {
      return null;
    }
    return {
      title: product.title,
      imageUrl: product.imageUrl || null,
      productUrl: product.productUrl,
      priceCents: product.priceCents ?? null,
    };
  } catch (error) {
    logHttpFailure(`[${config.label}] Barcode lookup failed`, error);
    return null;
  }
}

/** URL-first refresh: `/products/{handle}` → product JSON (no search). */
export async function fetchShopifyProductByUrl(
  config: ShopifyRetailerConfig,
  productUrl: string,
  barcode?: string | null,
): Promise<ShopifyProduct | null> {
  const handle = productUrl.match(/\/products\/([a-z0-9][a-z0-9_-]*)/i)?.[1];
  if (!handle) return null;
  return fetchShopifyProductByHandle(config, handle, barcode);
}

export { stripHtml };
