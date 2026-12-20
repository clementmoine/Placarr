import { randomUUID } from "node:crypto";

import { httpGet } from "@/lib/http/httpClient";
import { solverJsonBody } from "@/lib/http/solverBody";
import {
  decodeHtmlEntities,
  cleanHtmlLine as cleanText,
} from "@/lib/text/html";
import { normalizeProductBarcode } from "@/core/identify/normalize";
import {
  retailerProductBarcodeConfirmed,
  retailerProductUrlBarcodeConflicts,
} from "@/core/commerce/retailer/productUrl";
import { retailerListingHitWorthOpening } from "@/core/commerce/retailer/metadataLookup";
import {
  flareSolverrDestroySession,
  flareSolverrRequestGet,
} from "@/lib/http/flareSolverr";
import { trawlScrapePage } from "@/lib/http/trawl";
import { isAbortError } from "@/lib/http/abort";
import {
  promoteChasseSearchEvidence,
  readChasseSearchEvidence,
} from "./durableEvidence";
import {
  absoluteUrlFromBase,
  firstSchemaStringValue as firstSchemaValue,
  metaContent,
  parseJsonLdBlocks,
  schemaNames,
  schemaNumber as parseNumber,
  schemaTypes,
} from "@/providers/shared/jsonLdHtml";
import { browserHeaders } from "@/lib/http/userAgents";
import { escapeRegExp } from "@/lib/text/regex";
import { sleep } from "@/lib/async";
import { createLog } from "@/lib/log";

const chasseAuxLivresLog = createLog("ChasseAuxLivres");

export interface ChasseAuxLivresProduct {
  name: string;
  coverUrl?: string;
  images?: string[];
  productUrl?: string;
  sku?: string;
  barcode?: string | null;
  description?: string;
  authors?: string[];
  publisher?: string;
  category?: string;
  ratingValue?: number;
  ratingCount?: number;
  priceNew?: number; // landed cents (item + shipping), single-product resolution
  priceUsed?: number; // landed cents (item + shipping), single-product resolution
  priceNewItem?: number;
  priceUsedItem?: number;
  shippingNew?: number;
  shippingUsed?: number;
}

type ChasseProductValidator = (product: ChasseAuxLivresProduct) => boolean;

type ChasseResolveOptions = {
  validateProduct?: ChasseProductValidator;
  anchoredItemBarcode?: string | null;
  /** Nom de l'objet : sans code-barres, une ligne de liste doit lui ressembler. */
  requestedName?: string;
  signal?: AbortSignal;
};

/** Ce qu'une ligne de liste doit rappeler pour mériter l'ouverture de sa fiche. */
type ChasseListingReference = { requestedName?: string; searchQuery?: string };

function chasseCatalogBarcodeConfirmed(
  product: ChasseAuxLivresProduct,
  itemBarcode: string,
): boolean {
  return retailerProductBarcodeConfirmed(
    product.productUrl,
    product.barcode,
    itemBarcode,
  );
}

const CHASSE_SEARCH_PAGE_BATCH = 1;
const CHASSE_SEARCH_MAX_PAGES = 3;
const CHASSE_SEARCH_MAX_PAGES_ANCHORED = 8;

type ChassePageHtml = {
  html: string;
  finalUrl: string;
  flareSession?: string;
};

function chasseSearchMaxPages(anchoredItemBarcode?: string | null): number {
  return normalizeProductBarcode(anchoredItemBarcode)
    ? CHASSE_SEARCH_MAX_PAGES_ANCHORED
    : CHASSE_SEARCH_MAX_PAGES;
}

function extractChasseSearchContext(
  html: string,
): { hash: string; duih: string } | null {
  const hashContMatch = html.match(
    /id="hash-cont"[^>]*data-hash="([^"]+)"[^>]*data-duih="([^"]*)"/i,
  );
  if (hashContMatch) {
    return { hash: hashContMatch[1], duih: hashContMatch[2] ?? "" };
  }

  const hash = html.match(/data-hash="([^"]+)"/)?.[1];
  if (!hash) return null;
  const duih = html.match(/data-duih="([^"]*)"/)?.[1] ?? "";
  return { hash, duih };
}

function buildChasseSearchResultsUrl(
  hash: string,
  page: number,
  duih: string,
): string {
  const params = new URLSearchParams({
    h: hash,
    p: String(page),
    l: String(CHASSE_SEARCH_PAGE_BATCH),
    duih,
  });
  return `https://www.chasse-aux-livres.fr/rest/search-results?${params.toString()}`;
}

/**
 * JSON de la page de résultats, brut ou tel que le navigateur du solver
 * l'affiche (vue texte, entités échappées).
 */
export function parseChasseSearchResultsPayload(
  raw: unknown,
): ChasseSearchPayload | null {
  if (raw && typeof raw === "object") return raw as ChasseSearchPayload;
  if (typeof raw !== "string") return null;
  const parsed = solverJsonBody(raw);
  return parsed && typeof parsed === "object" && !Array.isArray(parsed)
    ? (parsed as ChasseSearchPayload)
    : null;
}

async function createChasseFlareSession(
  searchUrl: string,
  signal?: AbortSignal,
): Promise<{ session: string; html: string } | null> {
  const session = `placarr-chasse-${randomUUID()}`;
  const html = await flareSolverrRequestGet(searchUrl, {
    session,
    maxTimeoutMs: CHASSE_FLARESOLVERR_TIMEOUT_MS,
    signal,
  });
  if (!html || isProtectedLoginPage(html, searchUrl)) {
    await flareSolverrDestroySession(session, signal);
    return null;
  }
  return { session, html };
}

const CHASSE_AUX_LIVRES_HEADERS = {
  ...browserHeaders("html"),
  Referer: "https://www.chasse-aux-livres.fr/",
};
const CHASSE_AUX_LIVRES_TIMEOUT_MS = 8_000;
const CHASSE_FLARESOLVERR_TIMEOUT_MS = 25_000;

function chasseDirectSearchPageIsUsable(
  html: string,
  finalUrl: string,
): boolean {
  if (finalUrl.includes("/prix/")) return true;
  return extractChasseSearchContext(html) !== null;
}

function chasseDirectPageIsUsable(
  html: string,
  finalUrl: string,
  requestUrl: string,
): boolean {
  if (finalUrl.includes("/prix/") || requestUrl.includes("/prix/")) {
    const product = parseChasseAuxLivresProductPage(html, finalUrl);
    return Boolean(product?.name && product?.sku);
  }
  if (requestUrl.includes("/search?")) {
    return chasseDirectSearchPageIsUsable(html, finalUrl);
  }
  return true;
}

async function fetchChassePageHtml(
  url: string,
  signal?: AbortSignal,
  options: { flareSession?: string } = {},
): Promise<ChassePageHtml | null> {
  if (options.flareSession) {
    const flareHtml = await flareSolverrRequestGet(url, {
      session: options.flareSession,
      maxTimeoutMs: CHASSE_FLARESOLVERR_TIMEOUT_MS,
      signal,
    });
    if (!flareHtml || isProtectedLoginPage(flareHtml, url)) return null;
    return {
      html: flareHtml,
      finalUrl: url,
      flareSession: options.flareSession,
    };
  }

  try {
    const response = await httpGet(url, {
      headers: CHASSE_AUX_LIVRES_HEADERS,
      timeout: CHASSE_AUX_LIVRES_TIMEOUT_MS,
      responseType: "text",
      transformResponse: [(body) => body],
      signal,
    });
    const html = String(response.data || "");
    const finalUrl = response.request?.res?.responseUrl || url;
    if (
      html &&
      !isProtectedLoginPage(html, finalUrl) &&
      chasseDirectPageIsUsable(html, finalUrl, url)
    ) {
      return { html, finalUrl };
    }
  } catch (error) {
    if (isAbortError(error)) throw error;
    // Fall through to FlareSolverr when direct access is blocked.
  }

  const session = `placarr-chasse-${randomUUID()}`;
  const flareHtml = await flareSolverrRequestGet(url, {
    session,
    maxTimeoutMs: CHASSE_FLARESOLVERR_TIMEOUT_MS,
    signal,
  });
  if (!flareHtml || isProtectedLoginPage(flareHtml, url)) {
    await flareSolverrDestroySession(session, signal);
    return null;
  }
  return { html: flareHtml, finalUrl: url, flareSession: session };
}

function describeChasseError(error: unknown): string {
  const requestError = error as {
    response?: { status?: number };
    code?: string;
    message?: string;
    cause?: { code?: string; message?: string };
  };
  const status = requestError.response?.status;
  if (typeof status === "number") return `HTTP ${status}`;
  const code = requestError.code || requestError.cause?.code;
  const message = error instanceof Error ? error.message : requestError.message;
  return [code, message].filter(Boolean).join(" - ") || "unknown error";
}

function buildSearchUrl(barcode: string, catalog: string): string {
  return `https://www.chasse-aux-livres.fr/search?query=${encodeURIComponent(barcode)}&catalog=${encodeURIComponent(catalog)}`;
}

function chasseProductUrlFromQuery(query: string): string | null {
  try {
    const url = new URL(query);
    if (!/(^|\.)chasse-aux-livres\.fr$/i.test(url.hostname)) return null;
    if (!url.pathname.includes("/prix/")) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function isProtectedLoginPage(html: string, finalUrl = ""): boolean {
  return (
    finalUrl.includes("/login?protect=true") ||
    /<title[^>]*>\s*Connexion\s+-\s+Chasse aux livres/i.test(html)
  );
}

function parseRedirProduct(redir: string): ChasseAuxLivresProduct | null {
  const parts = redir.split("?")[0].split("/");
  const slug = parts[parts.length - 1];
  if (!slug) return null;

  const title = decodeHtmlEntities(
    slug
      .split("-")
      .map((word: string) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(" "),
  ).trim();

  return title ? { name: title } : null;
}

function parsePublisherFromHtml(html: string): string | undefined {
  const biblioMatch = html.match(
    /<div[^>]*id=["']biblio-lines["'][^>]*>([\s\S]*?)<\/div>\s*<\/div>/i,
  );
  const text = cleanText(biblioMatch?.[1]?.replace(/<[^>]+>/g, " "));
  const publisher = text?.match(/\bParu chez\s+(.+?)(?:\s+-|$)/i)?.[1];
  return cleanText(publisher);
}

const CHASSE_PRODUCT_MEDIA_PATH = /\/v7\/(?:_zmx1_|_fns2_|_xkp3_|photo)\//i;

function isChasseProductMediaUrl(url: string): boolean {
  if (!CHASSE_PRODUCT_MEDIA_PATH.test(url)) return false;
  if (/\/v7\/_c_\//i.test(url)) return false;
  return /\.(?:jpe?g|png|webp)$/i.test(url);
}

/** Product header only — marketplace offer rows live under `#offers`. */
function extractChasseProductHeaderHtml(html: string): string {
  const offersIdx = html.search(/\bid=["']offers["']/i);
  return offersIdx >= 0 ? html.slice(0, offersIdx) : html;
}

function pushUniqueChasseImage(
  images: string[],
  seen: Set<string>,
  rawUrl?: string | null,
): void {
  const normalized = absoluteUrlFromBase(
    "https://www.chasse-aux-livres.fr",
    rawUrl?.split("?")[0],
  );
  if (!normalized || !isChasseProductMediaUrl(normalized)) return;
  const key = normalized.toLowerCase();
  if (seen.has(key)) return;
  seen.add(key);
  images.push(normalized);
}

function extractChasseDataThumbsGallery(html: string): string[] {
  const match =
    html.match(
      /\bid=["']book-details["'][^>]*\bdata-thumbs=["'](\[[\s\S]*?\])["']/i,
    ) ??
    html.match(
      /\bdata-thumbs=["'](\[[\s\S]*?\])["'][^>]*\bid=["']book-details["']/i,
    );
  if (!match?.[1]) return [];

  try {
    const parsed = JSON.parse(decodeHtmlEntities(match[1])) as Array<{
      thumb?: string;
      full?: string;
    }>;
    if (!Array.isArray(parsed)) return [];

    const seen = new Set<string>();
    const images: string[] = [];
    for (const entry of parsed) {
      pushUniqueChasseImage(images, seen, entry.full || entry.thumb);
    }
    return images;
  } catch {
    return [];
  }
}

function extractChasseHeaderImgGallery(html: string): string[] {
  const header = extractChasseProductHeaderHtml(html);
  const seen = new Set<string>();
  const images: string[] = [];

  for (const match of header.matchAll(/<img\b[^>]*>/gi)) {
    const tag = match[0];
    const src =
      tag.match(/\bsrc=["']([^"']+)["']/i)?.[1] ||
      tag.match(/\bdata-forhisto=["']([^"']+)["']/i)?.[1];
    pushUniqueChasseImage(images, seen, src);
  }

  return images;
}

export function extractChasseAuxLivresProductImages(html: string): string[] {
  const fromThumbs = extractChasseDataThumbsGallery(html);
  if (fromThumbs.length > 0) return fromThumbs;
  return extractChasseHeaderImgGallery(html);
}

export function parseChasseAuxLivresProductPage(
  html: string,
  productUrl?: string,
): ChasseAuxLivresProduct | null {
  const schemas = parseJsonLdBlocks(html);
  const productSchema = schemas.find((schema) => {
    const types = schemaTypes(schema?.["@type"]).map((type) =>
      type.toLowerCase(),
    );
    return types.includes("product") || types.includes("book");
  });

  const name =
    firstSchemaValue(productSchema?.name) ||
    metaContent(html, "og:title") ||
    html
      .match(/<title[^>]*>([^<]+)<\/title>/i)?.[1]
      ?.replace(/\s+-\s+les Prix.*$/i, "");
  const cleanName = cleanText(name);
  if (!cleanName) return null;

  const image =
    firstSchemaValue(productSchema?.image) ||
    metaContent(html, "og:image") ||
    metaContent(html, "twitter:image") ||
    html.match(/<img[^>]*id=["']book-cover["'][^>]*src=["']([^"']+)["']/i)?.[1];
  const galleryImages = extractChasseAuxLivresProductImages(html);
  const coverUrl =
    absoluteUrlFromBase(
      "https://www.chasse-aux-livres.fr",
      (Array.isArray(image) ? image[0] : image)?.split("?")[0],
    ) || galleryImages[0];
  const aggregateRating = productSchema?.aggregateRating as
    { ratingValue?: unknown; ratingCount?: unknown } | undefined;
  const sku =
    firstSchemaValue(productSchema?.sku) ||
    productUrl?.match(/\/prix\/([^/]+)/)?.[1];
  const barcode =
    normalizeProductBarcode(firstSchemaValue(productSchema?.isbn)) ||
    normalizeProductBarcode(firstSchemaValue(productSchema?.gtin13)) ||
    normalizeProductBarcode(
      html.match(/\b(?:EAN|ISBN(?:-13)?)\D{0,24}(\d[\d\s-]{10,20}\d)/i)?.[1],
    );

  return {
    name: cleanName,
    coverUrl,
    images:
      galleryImages.length > 0
        ? galleryImages
        : coverUrl
          ? [coverUrl]
          : undefined,
    productUrl,
    sku: cleanText(sku),
    barcode,
    description:
      firstSchemaValue(productSchema?.description) ||
      metaContent(html, "description") ||
      metaContent(html, "og:description"),
    authors: schemaNames(productSchema?.author),
    publisher:
      firstSchemaValue(productSchema?.publisher) ||
      parsePublisherFromHtml(html),
    category: firstSchemaValue(productSchema?.category),
    ratingValue: parseNumber(aggregateRating?.ratingValue),
    ratingCount: parseNumber(aggregateRating?.ratingCount),
  };
}

function extractCoverFromListing(
  html: string,
  redir?: string,
): string | undefined {
  if (!html) return undefined;

  if (redir) {
    const hrefPattern = escapeRegExp(redir);
    const linkedImg = html.match(
      new RegExp(
        `<a[^>]*href="${hrefPattern}"[^>]*>[\\s\\S]*?<img[^>]*src="([^"]+)"`,
        "i",
      ),
    );
    if (linkedImg?.[1]) {
      return linkedImg[1].split("?")[0];
    }
  }

  const srcAlt = html.match(/<img[^>]*src="([^"]+)"[^>]*alt="([^"]+)"/i);
  if (srcAlt?.[1]) return srcAlt[1].split("?")[0];

  const altSrc = html.match(/<img[^>]*alt="([^"]+)"[^>]*src="([^"]+)"/i);
  if (altSrc?.[2]) return altSrc[2].split("?")[0];

  return undefined;
}

function parseListingProducts(html: string): ChasseAuxLivresProduct[] {
  const products: ChasseAuxLivresProduct[] = [];

  for (const match of html.matchAll(
    /<a[^>]*href="([^"]*\/prix\/[^"]+)"[^>]*>[\s\S]*?<img[^>]*src="([^"]+)"[^>]*alt="([^"]+)"/gi,
  )) {
    const name = cleanText(match[3]);
    if (name && !products.some((product) => product.name === name)) {
      products.push({
        name,
        productUrl: absoluteUrlFromBase(
          "https://www.chasse-aux-livres.fr",
          match[1],
        ),
        coverUrl: absoluteUrlFromBase(
          "https://www.chasse-aux-livres.fr",
          match[2].split("?")[0],
        ),
      });
    }
  }

  for (const match of html.matchAll(
    /<img[^>]*src="([^"]+)"[^>]*alt="([^"]+)"/gi,
  )) {
    const coverUrl = absoluteUrlFromBase(
      "https://www.chasse-aux-livres.fr",
      match[1].split("?")[0],
    );
    const name = cleanText(match[2]);
    if (name && !products.some((product) => product.name === name)) {
      products.push({ name, coverUrl });
    }
  }

  if (products.length === 0) {
    for (const match of html.matchAll(
      /<img[^>]*alt="([^"]+)"[^>]*src="([^"]+)"/gi,
    )) {
      const name = cleanText(match[1]);
      const coverUrl = absoluteUrlFromBase(
        "https://www.chasse-aux-livres.fr",
        match[2].split("?")[0],
      );
      if (name && !products.some((product) => product.name === name)) {
        products.push({ name, coverUrl });
      }
    }
  }

  if (products.length === 0) {
    const titleMatch = html.match(/title="([^"]+)"/);
    if (titleMatch) {
      const name = cleanText(titleMatch[1]);
      products.push({
        name: name || titleMatch[1].trim(),
      });
    }
  }

  return products;
}

type ChasseSearchPayload = { redir?: unknown; d?: unknown; c?: number };

/** SearchYield hit from REST listing HTML — title + /prix/ URL before any fiche GET. */
export type ChasseSearchHit = {
  name: string;
  productUrl: string;
  coverUrl?: string;
};

export function parseChasseSearchHitsFromPayload(
  data: ChasseSearchPayload | null | undefined,
): ChasseSearchHit[] {
  const hits: ChasseSearchHit[] = [];
  const seen = new Set<string>();

  const redir = typeof data?.redir === "string" ? data.redir.trim() : "";
  if (redir) {
    const url = absoluteUrlFromBase("https://www.chasse-aux-livres.fr", redir);
    if (url && !seen.has(url)) {
      seen.add(url);
      hits.push({ name: "", productUrl: url });
    }
  }

  for (const product of parseListingProducts(String(data?.d || ""))) {
    const url = absoluteUrlFromBase(
      "https://www.chasse-aux-livres.fr",
      product.productUrl,
    );
    if (!url || seen.has(url)) continue;
    seen.add(url);
    hits.push({
      name: product.name,
      productUrl: url,
      ...(product.coverUrl ? { coverUrl: product.coverUrl } : {}),
    });
  }

  return hits;
}

/**
 * Prefer SearchYield rows that already satisfy barcode / soft title validators
 * so we detail-GET the winner first (and usually only).
 */
export function orderChasseSearchHits(
  hits: ChasseSearchHit[],
  options: {
    anchoredBarcode?: string;
    validateProduct?: ChasseProductValidator;
  } & ChasseListingReference = {},
): ChasseSearchHit[] {
  let list = hits.filter((hit) => hit.productUrl);
  if (list.length === 0) return [];

  if (options.validateProduct) {
    const softPass = list.filter((hit) =>
      options.validateProduct!({
        name: hit.name || hit.productUrl,
        productUrl: hit.productUrl,
        coverUrl: hit.coverUrl,
      }),
    );
    if (softPass.length > 0) list = softPass;
  }

  // Sans code-barres, chaque fiche ouverte coûte un rendu par le solver : une
  // ligne dont le libellé ne ressemble ni au nom demandé ni à la requête
  // n'est pas ouverte (filtre partagé des boutiques).
  const reference = options.requestedName || options.searchQuery;
  if (!options.anchoredBarcode && reference) {
    list = list.filter((hit) =>
      retailerListingHitWorthOpening({
        requestedName: reference,
        searchQuery: options.searchQuery,
        listingLabel: hit.name,
      }),
    );
  }

  if (options.anchoredBarcode) {
    const confirmed: ChasseSearchHit[] = [];
    const rest: ChasseSearchHit[] = [];
    for (const hit of list) {
      // Une fiche dont l'URL porte un autre EAN est une autre édition : on
      // ne la paie pas d'un rendu par le solver pour la rejeter ensuite.
      if (
        retailerProductUrlBarcodeConflicts(
          hit.productUrl,
          options.anchoredBarcode,
        )
      ) {
        continue;
      }
      if (
        retailerProductBarcodeConfirmed(
          hit.productUrl,
          null,
          options.anchoredBarcode,
        )
      ) {
        confirmed.push(hit);
      } else {
        rest.push(hit);
      }
    }
    return [...confirmed, ...rest];
  }

  return list;
}

/**
 * Walk ordered SearchYield hits → first validated fiche (no search/REST).
 * Used for durable evidence reuse and shared with the live search path.
 */
async function resolveProductFromChasseSearchHits(
  hits: ChasseSearchHit[],
  options: {
    validateProduct?: ChasseProductValidator;
    anchoredBarcode?: string;
    flareSession?: string;
    signal?: AbortSignal;
  } & ChasseListingReference,
): Promise<{
  url: string;
  html: string;
  product: ChasseAuxLivresProduct;
} | null> {
  const candidateHits = orderChasseSearchHits(hits, {
    validateProduct: options.validateProduct,
    anchoredBarcode: options.anchoredBarcode,
    requestedName: options.requestedName,
    searchQuery: options.searchQuery,
  });
  for (const hit of candidateHits) {
    const productPage = await fetchProductPage(
      hit.productUrl,
      options.signal,
      options.flareSession,
    );
    if (!productPage) continue;
    if (
      options.validateProduct &&
      !options.validateProduct(productPage.product)
    ) {
      continue;
    }
    if (
      options.anchoredBarcode &&
      !chasseCatalogBarcodeConfirmed(
        productPage.product,
        options.anchoredBarcode,
      )
    ) {
      continue;
    }
    return productPage;
  }
  return null;
}

async function fetchChasseSearchResultsPage(
  searchUrl: string,
  context: { hash: string; duih: string },
  page: number,
  options: { flareSession?: string; signal?: AbortSignal } = {},
): Promise<ChasseSearchPayload | null> {
  const resultsUrl = buildChasseSearchResultsUrl(
    context.hash,
    page,
    context.duih,
  );

  try {
    const resultsRes = await httpGet(resultsUrl, {
      headers: {
        ...CHASSE_AUX_LIVRES_HEADERS,
        Referer: searchUrl,
      },
      timeout: CHASSE_AUX_LIVRES_TIMEOUT_MS,
      signal: options.signal,
      validateStatus: () => true,
    });
    const payload = parseChasseSearchResultsPayload(resultsRes.data);
    if (payload && (payload.c ?? 0) > 0) return payload;
  } catch (error) {
    if (isAbortError(error)) throw error;
  }

  if (options.flareSession) {
    try {
      const scraped = await trawlScrapePage(resultsUrl, {
        signal: options.signal,
        maxTimeoutMs: CHASSE_FLARESOLVERR_TIMEOUT_MS,
        requestTimeoutMs: CHASSE_FLARESOLVERR_TIMEOUT_MS + 5_000,
      });
      const payload = parseChasseSearchResultsPayload(scraped.html);
      if (payload && (payload.c ?? 0) > 0) return payload;
    } catch (error) {
      if (isAbortError(error)) throw error;
    }
  }

  if (options.flareSession) {
    const html = await flareSolverrRequestGet(resultsUrl, {
      session: options.flareSession,
      maxTimeoutMs: CHASSE_FLARESOLVERR_TIMEOUT_MS,
      signal: options.signal,
    });
    return parseChasseSearchResultsPayload(html);
  }

  return null;
}

/** Session anti-robot d'une recherche : reçue de l'appelant, ou ouverte ici. */
type ChasseFlareState = { session?: string; owned: boolean };

/**
 * Une page de résultats. Si la première page ne répond pas sans session
 * anti-robot, en ouvre une (gardée dans `flare`, à fermer par l'appelant)
 * et réessaie une fois.
 */
async function fetchChasseSearchPageWithBootstrap(
  searchUrl: string,
  context: { hash: string; duih: string },
  page: number,
  flare: ChasseFlareState,
  signal?: AbortSignal,
): Promise<ChasseSearchPayload | null> {
  const data = await fetchChasseSearchResultsPage(searchUrl, context, page, {
    flareSession: flare.session,
    signal,
  });
  if (data || page !== 1 || flare.session) return data;
  const bootstrap = await createChasseFlareSession(searchUrl, signal);
  if (!bootstrap) return null;
  flare.session = bootstrap.session;
  flare.owned = true;
  return fetchChasseSearchResultsPage(searchUrl, context, page, {
    flareSession: flare.session,
    signal,
  });
}

async function resolveChasseSearchProductPage(
  searchUrl: string,
  html: string,
  options: {
    validateProduct?: ChasseProductValidator;
    anchoredBarcode?: string;
    flareSession?: string;
    signal?: AbortSignal;
  } & ChasseListingReference,
): Promise<{
  url: string;
  html: string;
  product: ChasseAuxLivresProduct;
} | null> {
  const context = extractChasseSearchContext(html);
  if (!context) return null;

  const flare: ChasseFlareState = {
    session: options.flareSession,
    owned: false,
  };
  const maxPages = chasseSearchMaxPages(options.anchoredBarcode);
  const accumulatedHits: ChasseSearchHit[] = [];
  let answeredEmpty = false;

  try {
    for (let page = 1; page <= maxPages; page += 1) {
      const data = await fetchChasseSearchPageWithBootstrap(
        searchUrl,
        context,
        page,
        flare,
        options.signal,
      );

      if (!data || (data.c ?? 0) < 1) {
        // Le site a répondu « rien » dès la première page : à retenir. Une
        // page sans réponse (panne, défi) ne dit rien et n'est pas retenue.
        answeredEmpty = Boolean(data) && page === 1;
        break;
      }

      if (typeof data.redir === "string" && data.redir.trim()) {
        const redirUrl = absoluteUrlFromBase(
          "https://www.chasse-aux-livres.fr",
          data.redir.trim(),
        );
        if (redirUrl) {
          accumulatedHits.push({ name: "", productUrl: redirUrl });
          await promoteChasseSearchEvidence(searchUrl, accumulatedHits);
          const redirPage = await fetchProductPage(
            redirUrl,
            options.signal,
            flare.session,
          );
          if (redirPage) {
            if (
              !options.validateProduct ||
              options.validateProduct(redirPage.product)
            ) {
              if (
                !options.anchoredBarcode ||
                chasseCatalogBarcodeConfirmed(
                  redirPage.product,
                  options.anchoredBarcode,
                )
              ) {
                return redirPage;
              }
            }
          }
        }
        break;
      }

      const pageHits = parseChasseSearchHitsFromPayload(data);
      accumulatedHits.push(...pageHits);
      const productPage = await resolveProductFromChasseSearchHits(pageHits, {
        validateProduct: options.validateProduct,
        anchoredBarcode: options.anchoredBarcode,
        requestedName: options.requestedName,
        searchQuery: options.searchQuery,
        flareSession: flare.session,
        signal: options.signal,
      });
      if (productPage) {
        await promoteChasseSearchEvidence(searchUrl, accumulatedHits);
        return productPage;
      }
    }

    if (accumulatedHits.length > 0 || answeredEmpty) {
      await promoteChasseSearchEvidence(searchUrl, accumulatedHits, {
        answeredEmpty,
      });
    }
  } finally {
    if (flare.owned && flare.session) {
      await flareSolverrDestroySession(flare.session, options.signal);
    }
  }

  return null;
}

async function collectChasseSearchPayloads(
  searchUrl: string,
  html: string,
  options: {
    flareSession?: string;
    maxPages?: number;
    signal?: AbortSignal;
  } = {},
): Promise<{ payloads: ChasseSearchPayload[]; answeredEmpty: boolean }> {
  const context = extractChasseSearchContext(html);
  if (!context) return { payloads: [], answeredEmpty: false };

  const flare: ChasseFlareState = {
    session: options.flareSession,
    owned: false,
  };
  const payloads: ChasseSearchPayload[] = [];
  let answeredEmpty = false;
  const maxPages = options.maxPages ?? CHASSE_SEARCH_MAX_PAGES;

  try {
    for (let page = 1; page <= maxPages; page += 1) {
      const data = await fetchChasseSearchPageWithBootstrap(
        searchUrl,
        context,
        page,
        flare,
        options.signal,
      );

      if (!data || (data.c ?? 0) < 1) {
        // « Rien » dès la première page, de la bouche du site : à retenir.
        answeredEmpty = Boolean(data) && page === 1;
        break;
      }
      payloads.push(data);
      if (typeof data.redir === "string" && data.redir.trim()) break;
    }
  } finally {
    if (flare.owned && flare.session) {
      await flareSolverrDestroySession(flare.session, options.signal);
    }
  }

  return { payloads, answeredEmpty };
}

async function fetchProductPage(
  productUrl: string,
  signal?: AbortSignal,
  flareSession?: string,
): Promise<{
  url: string;
  html: string;
  product: ChasseAuxLivresProduct;
} | null> {
  const page = await fetchChassePageHtml(productUrl, signal, { flareSession });
  if (!page) return null;
  const product = parseChasseAuxLivresProductPage(page.html, page.finalUrl);
  return product ? { url: page.finalUrl, html: page.html, product } : null;
}

async function resolveChasseAuxLivresProductPage(
  query: string,
  catalog: string,
  options: ChasseResolveOptions = {},
): Promise<{
  url: string;
  html: string;
  product?: ChasseAuxLivresProduct;
} | null> {
  const { validateProduct, anchoredItemBarcode, signal } = options;
  const anchoredBarcode = normalizeProductBarcode(anchoredItemBarcode);
  const listingReference: ChasseListingReference = {
    requestedName: options.requestedName,
    searchQuery: query,
  };

  const directProductUrl = chasseProductUrlFromQuery(query);
  if (directProductUrl) {
    const page = await fetchProductPage(directProductUrl, signal);
    if (!page) return null;
    if (validateProduct && !validateProduct(page.product)) return null;
    return page;
  }

  const searchUrl = buildSearchUrl(query, catalog);
  // Une recherche récente (même vide) fait foi : la relancer redonnerait
  // les mêmes lignes, au prix de deux rendus par le solver.
  const fromEvidence = await readChasseSearchEvidence(searchUrl);
  if (fromEvidence) {
    chasseAuxLivresLog.info(`Search evidence hit for ${searchUrl}`);
    return resolveProductFromChasseSearchHits(fromEvidence, {
      validateProduct,
      anchoredBarcode: anchoredBarcode || undefined,
      ...listingReference,
      signal,
    });
  }

  const initialPage = await fetchChassePageHtml(searchUrl, signal);
  if (!initialPage) return null;
  const html = initialPage.html;
  const finalUrl = initialPage.finalUrl;
  if (isProtectedLoginPage(html, finalUrl)) return null;

  const flareSession = initialPage.flareSession;

  try {
    if (finalUrl.includes("/prix/")) {
      const redirected = parseChasseAuxLivresProductPage(html, finalUrl);
      if (
        redirected &&
        (!validateProduct || validateProduct(redirected)) &&
        (!anchoredBarcode ||
          chasseCatalogBarcodeConfirmed(redirected, anchoredBarcode))
      ) {
        return { url: finalUrl, html, product: redirected };
      }
    }

    const resolved = await resolveChasseSearchProductPage(searchUrl, html, {
      validateProduct,
      anchoredBarcode: anchoredBarcode || undefined,
      ...listingReference,
      flareSession,
      signal,
    });
    if (resolved) return resolved;

    return null;
  } finally {
    if (flareSession) {
      await flareSolverrDestroySession(flareSession, signal);
    }
  }
}

export async function fetchChasseAuxLivresMetadataProduct(
  query: string,
  catalog = "fr",
  options: ChasseResolveOptions & {
    /** When true (default), also resolve marketplace best new/used prices. */
    withPrices?: boolean;
  } = {},
): Promise<ChasseAuxLivresProduct | null> {
  const trimmedQuery = query.trim();
  if (!trimmedQuery) return null;
  const withPrices = options.withPrices !== false;

  try {
    const page = await resolveChasseAuxLivresProductPage(
      trimmedQuery,
      catalog,
      {
        validateProduct: options.validateProduct,
        anchoredItemBarcode: options.anchoredItemBarcode,
        requestedName: options.requestedName,
        signal: options.signal,
      },
    );
    if (!page) return null;
    const product =
      page.product || parseChasseAuxLivresProductPage(page.html, page.url);
    if (!product) return null;

    if (!withPrices || !page.url) return product;

    const prices = await fetchChasseAuxLivresOffers(page.url, page.html);
    return prices ? { ...product, ...prices } : product;
  } catch (error) {
    if (isAbortError(error)) throw error;
    chasseAuxLivresLog.warn(
      `Metadata lookup failed for query ${trimmedQuery}: ${describeChasseError(error)}`,
    );
    return null;
  }
}

export async function fetchFromChasseAuxLivres(
  barcode: string,
  catalog: string,
  opts: { withPrices?: boolean } = {},
): Promise<ChasseAuxLivresProduct[]> {
  const searchUrl = buildSearchUrl(barcode, catalog);
  // Une recherche récente restée vide ne se redemande pas au solver.
  const known = await readChasseSearchEvidence(searchUrl);
  if (known && known.length === 0) return [];
  let flareSession: string | undefined;
  try {
    const initialPage = await fetchChassePageHtml(searchUrl);
    if (!initialPage) {
      chasseAuxLivresLog.warn(
        `Search is protected or unreachable for barcode ${barcode}`,
      );
      return [];
    }
    flareSession = initialPage.flareSession;
    const html = initialPage.html;
    const finalUrl = initialPage.finalUrl;

    if (finalUrl.includes("/prix/")) {
      chasseAuxLivresLog.info(`Direct redirect detected: ${finalUrl}`);
      const redirPath = finalUrl.replace(/^https?:\/\/[^/]+/, "");
      const product =
        parseChasseAuxLivresProductPage(html, finalUrl) ||
        parseRedirProduct(redirPath);
      if (product) {
        const coverUrl =
          product.coverUrl ||
          extractCoverFromListing(html) ||
          html
            .match(/<img[^>]*id="book-cover"[^>]*src="([^"]+)"/i)?.[1]
            ?.split("?")[0] ||
          html
            .match(/<img[^>]*class="[^"]*cover[^"]*"[^>]*src="([^"]+)"/i)?.[1]
            ?.split("?")[0];
        // Single product resolved: capture its prices in the same pass.
        const prices = opts.withPrices
          ? await fetchChasseAuxLivresOffers(finalUrl, html)
          : null;
        return [
          {
            ...product,
            coverUrl: absoluteUrlFromBase(
              "https://www.chasse-aux-livres.fr",
              coverUrl,
            ),
            productUrl: product.productUrl || finalUrl,
            ...(prices ?? {}),
          },
        ];
      }
    }

    const hashMatch = html.match(/data-hash="([^"]+)"/);
    if (!hashMatch) {
      chasseAuxLivresLog.warn(
        `Could not find data-hash in response HTML for barcode ${barcode}`,
      );
      return [];
    }

    const { payloads: searchPayloads, answeredEmpty } =
      await collectChasseSearchPayloads(searchUrl, html, {
        flareSession: initialPage.flareSession,
        maxPages: CHASSE_SEARCH_MAX_PAGES,
      });
    if (answeredEmpty) {
      await promoteChasseSearchEvidence(searchUrl, [], { answeredEmpty });
    }

    for (const data of searchPayloads) {
      if (typeof data.redir === "string" && data.redir.trim()) {
        const product = parseRedirProduct(data.redir.trim());
        if (product) {
          const coverUrl = extractCoverFromListing(
            String(data.d || ""),
            data.redir.trim(),
          );
          const productUrl = absoluteUrlFromBase(
            "https://www.chasse-aux-livres.fr",
            data.redir.trim(),
          );
          const prices = opts.withPrices
            ? await fetchChasseAuxLivresOffers(
                productUrl ||
                  `https://www.chasse-aux-livres.fr${data.redir.trim()}`,
              )
            : null;
          return [
            {
              ...product,
              productUrl,
              coverUrl: absoluteUrlFromBase(
                "https://www.chasse-aux-livres.fr",
                coverUrl,
              ),
              ...(prices ?? {}),
            },
          ];
        }
      }

      const products = parseListingProducts(String(data.d || ""));
      if (products.length > 0) {
        return products;
      }
    }

    return [];
  } catch (error) {
    chasseAuxLivresLog.warn(
      `Barcode lookup failed for ${barcode}: ${describeChasseError(error)}`,
    );
    return [];
  } finally {
    if (flareSession) {
      await flareSolverrDestroySession(flareSession);
    }
  }
}

export async function isChasseAuxLivresSearchProtected(
  barcode: string,
  catalog: string,
): Promise<boolean> {
  const page = await fetchChassePageHtml(buildSearchUrl(barcode, catalog));
  if (!page) return true;
  return isProtectedLoginPage(page.html, page.finalUrl);
}

type ChasseLookupOffer = {
  condition?: { _name?: string | null };
  price?: { amount?: number | null };
  shippingCost?: { amount?: number | null };
  fees?: { amount?: number | null };
  totalPrice?: { amount?: number | null };
};

type ChasseBestOfferTotals = {
  landedCents: number;
  itemCents: number;
  shippingCents: number;
};

/** Landed price (item + shipping + fees), matching CAL's recap "Meilleur prix". */
export function chasseOfferLandedPriceCents(
  offer: ChasseLookupOffer,
): number | null {
  if (
    typeof offer.totalPrice?.amount === "number" &&
    offer.totalPrice.amount > 0
  ) {
    return offer.totalPrice.amount;
  }
  if (typeof offer.price?.amount !== "number" || offer.price.amount <= 0) {
    return null;
  }
  const shipping =
    typeof offer.shippingCost?.amount === "number"
      ? offer.shippingCost.amount
      : 0;
  const fees = typeof offer.fees?.amount === "number" ? offer.fees.amount : 0;
  return offer.price.amount + shipping + fees;
}

function chasseBestOfferTotals(
  offer: ChasseLookupOffer,
): ChasseBestOfferTotals | null {
  const landedCents = chasseOfferLandedPriceCents(offer);
  if (landedCents == null) return null;
  const itemCents =
    typeof offer.price?.amount === "number" && offer.price.amount > 0
      ? offer.price.amount
      : landedCents;
  const shippingCents =
    typeof offer.shippingCost?.amount === "number"
      ? offer.shippingCost.amount
      : 0;
  return { landedCents, itemCents, shippingCents };
}

function pickLowerChasseOffer(
  current: ChasseBestOfferTotals | null,
  candidate: ChasseBestOfferTotals,
): ChasseBestOfferTotals {
  if (!current || candidate.landedCents < current.landedCents) return candidate;
  return current;
}

/**
 * Continue from a resolved product page to its marketplace offers and return the
 * cheapest new/used landed prices (cents, shipping included). Shared by the
 * dedicated price fetch and the scan-time combined lookup.
 */
async function fetchChasseAuxLivresOffers(
  redirUrl: string,
  prefetchedHtml?: string,
): Promise<{ priceNew?: number; priceUsed?: number } | null> {
  const extractParams = (htmlContent: string) => {
    const htmlTagMatch = htmlContent.match(/<html[^>]*>/i);
    const htmlTag = htmlTagMatch ? htmlTagMatch[0] : "";
    const duihMatch = htmlTag.match(/data-duih="([^"]*)"/);
    const duih = duihMatch ? duihMatch[1] : "";

    const bookDetailsMatch = htmlContent.match(
      /<[^>]*id="book-details"[^>]*>/i,
    );
    const bookDetails = bookDetailsMatch ? bookDetailsMatch[0] : "";
    const asinMatch = bookDetails.match(/data-asin="([^"]*)"/);
    const asin = asinMatch ? asinMatch[1] : "";

    const lvsMatch = htmlContent.match(/data-lvs="([^"]*)"/);
    const lvs = lvsMatch ? lvsMatch[1] : "";

    const fuzzMatch = bookDetails.match(/data-fuzz="([^"]*)"/);
    const fuzz = fuzzMatch ? fuzzMatch[1] : "false";

    const offersMatch = htmlContent.match(/<[^>]*id="offers"[^>]*>/i);
    const offers = offersMatch ? offersMatch[0] : "";
    const nbengMatch = offers.match(/data-nbeng="([^"]*)"/);
    const nbeng = nbengMatch ? parseInt(nbengMatch[1], 10) : 0;

    const linkMatch = htmlContent.match(/<[^>]*id="d-tp-lnk"[^>]*>/i);
    const link = linkMatch ? linkMatch[0] : "";
    const uiMatch = link.match(/data-ui="([^"]*)"/);
    const ui = uiMatch ? uiMatch[1] : "";

    return { asin, duih, lvs, fuzz, nbeng, ui };
  };

  try {
    let redirHtml =
      prefetchedHtml ??
      (
        await httpGet<string>(redirUrl, {
          headers: CHASSE_AUX_LIVRES_HEADERS,
          timeout: CHASSE_AUX_LIVRES_TIMEOUT_MS,
        })
      ).data;

    let params = extractParams(redirHtml);
    if (!params.asin) {
      chasseAuxLivresLog.warn(
        `Prices lookup: could not parse product details at ${redirUrl}`,
      );
      return null;
    }

    const ajaxHeaders = {
      ...CHASSE_AUX_LIVRES_HEADERS,
      Accept: "application/json, text/javascript, */*; q=0.01",
      "X-Requested-With": "XMLHttpRequest",
      Referer: redirUrl,
    };

    let retryCount = 0;
    const maxRetries = 2;
    let offersData: Record<string, unknown> | null = null;

    while (retryCount <= maxRetries) {
      const engines = Array.from({ length: params.nbeng }, (_, i) => i).join(
        "_",
      );
      const lookupUrl = `https://www.chasse-aux-livres.fr/rest/lookup/results?calls=offers&itemId=${params.asin}&retry=0&duih=${params.duih}&lvs=${params.lvs}&ui=${params.ui}&engines=${engines}&f=${params.fuzz}`;

      const lookupRes = await httpGet<{
        relook?: boolean;
        offers?: Record<string, unknown>;
      }>(lookupUrl, {
        headers: ajaxHeaders,
        timeout: CHASSE_AUX_LIVRES_TIMEOUT_MS,
      });
      const resData = lookupRes.data;

      if (resData.relook) {
        retryCount++;
        if (retryCount <= maxRetries) {
          chasseAuxLivresLog.info(
            `Relook is true, waiting 2.5s and retrying (${retryCount}/${maxRetries})...`,
          );
          await sleep(2500);
          // Refetch product page to get new session/lvs parameters
          redirHtml = (
            await httpGet<string>(redirUrl, {
              headers: CHASSE_AUX_LIVRES_HEADERS,
              timeout: CHASSE_AUX_LIVRES_TIMEOUT_MS,
            })
          ).data;
          params = extractParams(redirHtml);
        } else {
          chasseAuxLivresLog.warn(`Maximum retries reached at ${redirUrl}`);
        }
      } else {
        offersData = resData.offers ?? null;
        break;
      }
    }

    if (!offersData) return null;

    let minNew: ChasseBestOfferTotals | null = null;
    let minUsed: ChasseBestOfferTotals | null = null;

    for (const engineOffers of Object.values(offersData)) {
      if (!Array.isArray(engineOffers)) continue;
      for (const offer of engineOffers as ChasseLookupOffer[]) {
        const cond = offer.condition?._name ?? null;
        const totals = chasseBestOfferTotals(offer);
        if (!totals) continue;
        if (cond === "NEW") {
          minNew = pickLowerChasseOffer(minNew, totals);
        } else if (cond === "USED") {
          minUsed = pickLowerChasseOffer(minUsed, totals);
        }
      }
    }

    const result: {
      priceNew?: number;
      priceUsed?: number;
      priceNewItem?: number;
      priceUsedItem?: number;
      shippingNew?: number;
      shippingUsed?: number;
    } = {};
    if (minNew) {
      result.priceNew = minNew.landedCents;
      result.priceNewItem = minNew.itemCents;
      result.shippingNew = minNew.shippingCents;
    }
    if (minUsed) {
      result.priceUsed = minUsed.landedCents;
      result.priceUsedItem = minUsed.itemCents;
      result.shippingUsed = minUsed.shippingCents;
    }

    return Object.keys(result).length > 0 ? result : null;
  } catch (error) {
    chasseAuxLivresLog.warn(
      `Offers lookup failed at ${redirUrl}: ${describeChasseError(error)}`,
    );
    return null;
  }
}

export type ChasseAuxLivresPrices = {
  /** Landed price in cents (item + shipping + fees). */
  priceNew?: number;
  priceUsed?: number;
  priceNewItem?: number;
  priceUsedItem?: number;
  shippingNew?: number;
  shippingUsed?: number;
  productName?: string;
  sourceUrl?: string;
};

export async function fetchPricesFromChasseAuxLivres(
  query: string,
  catalog = "fr",
  options: Omit<ChasseResolveOptions, "signal"> = {},
): Promise<ChasseAuxLivresPrices | null> {
  const trimmedQuery = query.trim();
  if (!trimmedQuery) return null;

  try {
    const page = await resolveChasseAuxLivresProductPage(
      trimmedQuery,
      catalog,
      {
        validateProduct: options.validateProduct,
        anchoredItemBarcode: options.anchoredItemBarcode,
        requestedName: options.requestedName,
      },
    );
    if (!page) return null;
    const prices = await fetchChasseAuxLivresOffers(page.url, page.html);
    if (!prices) return null;
    return {
      ...prices,
      productName: page.product?.name,
      sourceUrl: page.url,
    };
  } catch (error) {
    chasseAuxLivresLog.warn(
      `Prices lookup failed for query ${trimmedQuery}: ${describeChasseError(error)}`,
    );
    return null;
  }
}
