import { httpGet } from "@/lib/http/httpClient";

import { fetchGetWithFlareFallback } from "@/lib/http/scrapeFetch";
import sharp from "sharp";
import { load, type CheerioAPI } from "cheerio";

import { decodeHtmlEntities } from "@/lib/text/html";
import { elementLine } from "@/providers/shared/jsonLdHtml";

import {
  barcodesEquivalent,
  normalizeProductBarcode,
} from "@/core/identify/normalize";
import { retailerCatalogBarcodeGate } from "@/core/commerce/retailer/productUrl";
import { philibertSearchEvidence } from "./durableEvidence";
import { browserHeaders } from "@/lib/http/userAgents";
import { SITE_URL as BASE_URL } from "./site";
import { logHttpFailure } from "@/lib/http/failureLog";
import { createLog } from "@/lib/log";

const philibertLog = createLog("Philibert");

// Philibert ne sert le vrai ratio que sur l'URL originale (sans token de
// taille) : toutes les variantes nommées sont paddées en carré. On lit donc
// juste l'en-tête JPEG (Range) pour mesurer l'aspect sans rapatrier l'image.
const IMAGE_HEADER_RANGE = "bytes=0-65535";
// Un fond doit être plus large que haut pour rendre correctement en `bg-cover`.
const BACKGROUND_MIN_RATIO = 1.15;
const HEADERS = browserHeaders("html");

export interface PhilibertSearchHit {
  url: string;
  title?: string;
  barcode?: string;
}

export interface PhilibertReview {
  author?: string;
  rating?: string;
  text?: string;
}

export interface PhilibertProduct {
  title?: string;
  description?: string;
  imageUrl?: string;
  barcode?: string;
  reference?: string;
  productId?: string;
  priceCents?: number;
  players?: string;
  playtime?: string;
  ageRating?: string;
  language?: string;
  rating?: string;
  reviewCount?: number;
  reviews?: PhilibertReview[];
  themes?: string[];
  mechanics?: string[];
  designers?: string[];
  publishers?: string[];
  country?: string;
  /** Toutes les images produit de la fiche (URLs originales, dédupliquées). */
  images?: string[];
  /** Visuel large retenu comme arrière-plan (résolu via mesure d'aspect). */
  backgroundImageUrl?: string;
  productUrl: string;
}

function parseFrenchPrice(value: string): number | undefined {
  const match = value.match(/([0-9]+(?:[.,][0-9]{1,2})?)/);
  if (!match) return undefined;
  const normalized = match[1].replace(",", ".");
  const amount = Number.parseFloat(normalized);
  if (!Number.isFinite(amount)) return undefined;
  return Math.round(amount * 100);
}

type Node = ReturnType<CheerioAPI>;

function toDocument(html: string | CheerioAPI): CheerioAPI {
  return typeof html === "string" ? load(html) : html;
}

function nodeLine(node: Node): string {
  return elementLine(node) ?? "";
}

export function parsePhilibertTopFeatures(html: string | CheerioAPI): {
  players?: string;
  playtime?: string;
  ageRating?: string;
  language?: string;
} {
  const $ = toDocument(html);
  const labels = $('[class*="product-top-features__item-label"]')
    .toArray()
    .map((label) => nodeLine($(label)))
    .filter(Boolean);

  const result: {
    players?: string;
    playtime?: string;
    ageRating?: string;
    language?: string;
  } = {};

  for (const label of labels) {
    const playersMatch = label.match(/^(\d+(?:\s*à\s*\d+)?)\s+joueurs?$/i);
    if (playersMatch) {
      result.players = playersMatch[1].replace(/\s+/g, " ").trim();
      continue;
    }

    const ageMatch = label.match(/(?:à partir de|dès)\s*(\d+)\s*ans?/i);
    if (ageMatch) {
      result.ageRating = `${ageMatch[1]}+`;
      continue;
    }

    if (
      /\bmin\b/i.test(label) ||
      /\d\s*h\b/i.test(label) ||
      /\d+h\b/i.test(label)
    ) {
      result.playtime = label;
      continue;
    }

    if (/^[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ\s-]+$/.test(label) && label.length <= 24) {
      result.language = label;
    }
  }

  return result;
}

export function parsePhilibertFeatureRows(
  html: string | CheerioAPI,
): Record<string, string[]> {
  const $ = toDocument(html);
  const rows: Record<string, string[]> = {};

  for (const element of $('li[class^="product-features__item"]')) {
    const item = $(element);
    const name = nodeLine(
      item.find('[class*="product-features__name"]').first(),
    );
    if (!name) continue;

    const values = item
      .find(".product-features__value")
      .toArray()
      .map((value) => nodeLine($(value)))
      .filter(Boolean);

    if (values.length === 0) continue;
    rows[name] = Array.from(new Set([...(rows[name] || []), ...values]));
  }

  return rows;
}

export function parsePhilibertProductId(url: string): string | undefined {
  const match = url.match(/\/(\d+)-[^/]+\.html(?:\?|$)/i);
  return match?.[1];
}

/** Identifiant numérique d'une image dans une URL CDN Philibert. */
export function philibertImageId(
  url: string | null | undefined,
): string | null {
  if (!url) return null;
  return url.match(/cdn1\.philibertnet\.com\/(\d+)/i)?.[1] ?? null;
}

/** Slug de fichier image attendu pour le produit (déduit de l'URL de la fiche). */
function parsePhilibertImageSlug(url: string): string | null {
  const file = url.split(/[?#]/)[0].split("/").pop() || "";
  const slug = file.replace(/\.html$/i, "").replace(/^\d+-/, "");
  return slug || null;
}

/**
 * Récupère les images produit de la fiche, dédupliquées par identifiant et
 * renvoyées en URL originale (seule à préserver le vrai ratio).
 *
 * Le filtrage par slug garantit qu'on ne ramasse jamais les images du carrousel
 * de produits liés (slug/code-barres différents dans le nom de fichier).
 */
export function parsePhilibertGalleryImages(
  html: string,
  url: string,
): string[] {
  const slug = parsePhilibertImageSlug(url);
  if (!slug) return [];

  const seen = new Set<string>();
  const images: string[] = [];
  for (const match of html.matchAll(
    /https:\/\/cdn1\.philibertnet\.com\/(\d+)(?:-[a-z_]+)?\/([^"'?\/ ]+)\.jpg/gi,
  )) {
    const [, id, file] = match;
    if (file !== slug || seen.has(id)) continue;
    seen.add(id);
    images.push(`https://cdn1.philibertnet.com/${id}/${slug}.jpg`);
  }
  return images;
}

/** Lit les dimensions d'une image en ne rapatriant que son en-tête JPEG. */
async function measurePhilibertImage(
  url: string,
): Promise<{ width: number; height: number } | null> {
  try {
    const response = await httpGet<ArrayBuffer>(url, {
      responseType: "arraybuffer",
      headers: { ...HEADERS, Accept: "image/*", Range: IMAGE_HEADER_RANGE },
      timeout: 8000,
      validateStatus: (status) => status >= 200 && status < 400,
    });
    const meta = await sharp(Buffer.from(response.data)).metadata();
    if (!meta.width || !meta.height) return null;
    return { width: meta.width, height: meta.height };
  } catch {
    return null;
  }
}

/**
 * Choisit, parmi les images produit hors couverture, le visuel paysage le plus
 * grand pour servir d'arrière-plan. Renvoie `undefined` si aucune n'est large.
 */
export async function resolvePhilibertBackgroundUrl(
  product: PhilibertProduct,
): Promise<string | undefined> {
  const coverId = philibertImageId(product.imageUrl);
  const extras = (product.images ?? []).filter(
    (url) => philibertImageId(url) !== coverId,
  );

  let best: { url: string; area: number } | null = null;
  for (const url of extras) {
    const dim = await measurePhilibertImage(url);
    if (!dim) continue;
    if (dim.width / dim.height < BACKGROUND_MIN_RATIO) continue;
    const area = dim.width * dim.height;
    if (!best || area > best.area) best = { url, area };
  }
  return best?.url;
}

/** Note « 4,6 / 5 » du premier `.note-value` sous `scope`. */
function noteValue($: CheerioAPI, scope: Node): string | undefined {
  for (const element of scope.find(
    '[class$="note-value"], [class*="note-value "]',
  )) {
    const value = /^\s*([0-9]+(?:[.,][0-9]+)?)\s*\/\s*5/.exec(
      $(element).text(),
    )?.[1];
    if (value) return value;
  }
  return undefined;
}

export function parsePhilibertReviewSummary(html: string | CheerioAPI): {
  rating?: string;
  reviewCount?: number;
} {
  const $ = toDocument(html);
  const reviewBlock = $('[class^="product-reviews"]').first();
  const rating = noteValue($, reviewBlock.length ? reviewBlock : $.root());
  const reviewCountMatch = $.root()
    .text()
    .match(/Voir les (\d+) avis/i);

  return {
    rating: rating?.replace(",", "."),
    reviewCount: reviewCountMatch
      ? Number.parseInt(reviewCountMatch[1], 10)
      : undefined,
  };
}

export function parsePhilibertReviewsHtml(html: string): PhilibertReview[] {
  const $ = load(html);
  const reviews: PhilibertReview[] = [];

  for (const element of $(".review-content__reviews-item.shadow-light")) {
    const item = $(element);
    const authorRaw = nodeLine(
      item
        .find('[class*="review-content__reviews-item-header-content-name"]')
        .first(),
    );
    const author =
      authorRaw.replace(/^L['’]avis de\s+/i, "").trim() || undefined;
    const rating = noteValue($, item)?.replace(",", ".");
    const text = nodeLine(
      item.find('[class*="review-content__reviews-item-content"]').first(),
    ).slice(0, 280);

    if (!author && !rating && !text) continue;

    reviews.push({
      author,
      rating,
      text: text || undefined,
    });
  }

  return reviews;
}

export async function fetchPhilibertReviews(
  productId: string,
): Promise<PhilibertReview[]> {
  try {
    const response = await fetchGetWithFlareFallback(
      `${BASE_URL}/fr/ajax/product/${productId}/reviews`,
      {
        headers: {
          ...HEADERS,
          Accept: "application/json, text/plain, */*",
          "X-Requested-With": "XMLHttpRequest",
        },
        timeout: 10000,
      },
    );
    const payload = response.data as { html?: unknown } | null | undefined;
    const html = typeof payload?.html === "string" ? payload.html : "";
    return parsePhilibertReviewsHtml(html).slice(0, 5);
  } catch (error) {
    philibertLog.error("Reviews fetch failed:", error);
    return [];
  }
}

export function parsePhilibertProductHtml(
  html: string,
  url: string,
): PhilibertProduct {
  const $ = load(html);
  const title = nodeLine($("h1").first()) || undefined;

  // Colonne de texte du bloc « Description », sans son titre ni la colonne
  // « Téléchargements » (règles du jeu).
  const descriptionBlock = $("#product-description").first();
  const description =
    nodeLine(
      descriptionBlock
        .find(".product-description__content")
        .first()
        .children("div")
        .first(),
    ) ||
    nodeLine(
      descriptionBlock.find('div[class^="product-description"]').first(),
    ) ||
    nodeLine(descriptionBlock) ||
    undefined;

  const imageCandidates = [
    ...html.matchAll(/https:\/\/cdn1\.philibertnet\.com\/[^"' ]+\.jpg/gi),
  ].map((match) => match[0].split("?")[0]);

  const imagePriority = [
    "large_default",
    "thickbox_default",
    "home_default",
    "medium_default",
    "small_default",
  ];
  const imageUrl =
    imagePriority
      .map((token) =>
        imageCandidates.find((candidate) => candidate.includes(token)),
      )
      .find(Boolean) || imageCandidates[0];

  const featureRows = parsePhilibertFeatureRows($);
  const topFeatures = parsePhilibertTopFeatures($);
  const reviewSummary = parsePhilibertReviewSummary($);

  const barcodeFromUrl = url.match(/-(\d{8,14})\.html$/)?.[1];
  const barcode =
    featureRows.EAN?.[0] ||
    barcodeFromUrl ||
    html.match(/(?:EAN|GTIN)[^0-9]*([0-9]{8,14})/i)?.[1] ||
    undefined;

  const priceText =
    $('p[class^="price"]')
      .first()
      .text()
      .match(/([0-9]+(?:[.,][0-9]{1,2})?)\s*€/)?.[1] ||
    $('[itemprop="price"][content]').first().attr("content") ||
    html.match(/"price_amount"\s*:\s*([0-9.]+)/i)?.[1];

  const priceCents = priceText ? parseFrenchPrice(`${priceText}€`) : undefined;

  return {
    title,
    description: description || undefined,
    imageUrl,
    images: parsePhilibertGalleryImages(html, url),
    barcode,
    reference: featureRows.Référence?.[0] || featureRows.Reference?.[0],
    productId: parsePhilibertProductId(url),
    priceCents,
    players: topFeatures.players,
    playtime: topFeatures.playtime,
    ageRating: topFeatures.ageRating,
    language: topFeatures.language || featureRows["Langue(s)"]?.[0],
    rating:
      reviewSummary.rating ||
      featureRows["Note globale"]?.[0]?.replace(",", "."),
    reviewCount: reviewSummary.reviewCount,
    themes: featureRows["Thème(s)"],
    mechanics: featureRows["Mécanisme(s)"],
    designers: featureRows.Création,
    publishers: featureRows.Editeur,
    country: featureRows["Pays de Provenance"]?.[0],
    productUrl: url,
  };
}

function parseProductLinks(
  html: string,
  preferredBarcode?: string,
): PhilibertSearchHit[] {
  const hits: PhilibertSearchHit[] = [];
  const seen = new Set<string>();

  const $ = load(html);
  for (const element of $("[href]")) {
    const path = $(element).attr("href") ?? "";
    if (!/^\/fr\/[^"]+\/\d+-[^"]+\.html$/i.test(path)) continue;
    if (seen.has(path)) continue;
    seen.add(path);

    const barcodeMatch = path.match(/-(\d{8,14})\.html$/);
    const barcode = barcodeMatch?.[1];
    const slug =
      path
        .split("/")
        .pop()
        ?.replace(/\.html$/, "") || "";
    const titlePart = slug.replace(/-\d{8,14}$/, "").replace(/^\d+-/, "");
    const title = titlePart
      ? decodeHtmlEntities(
          titlePart
            .split("-")
            .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
            .join(" "),
        )
      : undefined;

    hits.push({
      url: `${BASE_URL}${path}`,
      title,
      barcode,
    });
  }

  if (preferredBarcode) {
    const exact = hits.filter((hit) =>
      barcodesEquivalent(hit.barcode, preferredBarcode),
    );
    if (exact.length > 0) return exact;
  }

  return hits;
}

/** @internal exported for unit tests */
export function parsePhilibertProductLinksForTests(
  html: string,
  preferredBarcode?: string,
): PhilibertSearchHit[] {
  return parseProductLinks(html, preferredBarcode);
}

export async function searchPhilibertHits(
  query: string,
  barcode?: string | null,
  hitLimit = 8,
): Promise<PhilibertSearchHit[]> {
  const cleanedQuery = query.trim();
  const cleanedBarcode = normalizeProductBarcode(barcode) || "";
  const searchTerm = cleanedBarcode || cleanedQuery;
  if (!searchTerm) return [];

  const searchUrl = `${BASE_URL}/fr/recherche?search_query=${encodeURIComponent(searchTerm)}`;
  const found = await philibertSearchEvidence.readOrSearch(
    searchUrl,
    philibertLog,
    async () => {
      try {
        const response = await fetchGetWithFlareFallback(searchUrl, {
          headers: HEADERS,
          timeout: 10000,
        });
        // Liste complète : la preuve sert aussi aux appels de limite différente.
        return parseProductLinks(
          String(response.data ?? ""),
          cleanedBarcode || undefined,
        );
      } catch (error) {
        logHttpFailure("[Philibert] Search failed", error);
        return [];
      }
    },
  );
  return found.slice(0, hitLimit);
}

export async function searchPhilibert(
  query: string,
  barcode?: string | null,
): Promise<PhilibertSearchHit | null> {
  const hits = await searchPhilibertHits(query, barcode, 1);
  return hits[0] || null;
}

export async function fetchPhilibertProduct(
  url: string,
): Promise<PhilibertProduct> {
  const response = await fetchGetWithFlareFallback(url, {
    headers: HEADERS,
    timeout: 10000,
  });

  const product = parsePhilibertProductHtml(response.data as string, url);
  if (product.productId) {
    product.reviews = await fetchPhilibertReviews(product.productId);
  }

  return product;
}

export type BarcodeProductHit = {
  title: string;
  imageUrl?: string | null;
  /** Absolute product fiche URL from the same scrape as identification. */
  productUrl?: string | null;
  /** New price (cents) read from the same product page as the identification. */
  priceCents?: number | null;
  players?: string | null;
  playtime?: string | null;
  ageRating?: string | null;
};

export async function fetchPhilibertBarcodeProduct(
  barcode: string,
): Promise<BarcodeProductHit | null> {
  const normalizedBarcode = normalizeProductBarcode(barcode);
  if (!normalizedBarcode) return null;

  try {
    const hit = await searchPhilibert("", normalizedBarcode);
    if (!hit) return null;

    const product = await fetchPhilibertProduct(hit.url);
    const title = product.title || hit.title;
    if (!title) return null;

    const resolvedBarcode =
      normalizeProductBarcode(product.barcode) ||
      normalizeProductBarcode(hit.barcode);
    const gate = retailerCatalogBarcodeGate({
      productUrl: hit.url,
      productBarcode: resolvedBarcode,
      itemBarcode: normalizedBarcode,
    });
    if (!gate.catalogBarcodeConfirmed || gate.barcodeContradicted) return null;

    return {
      title,
      imageUrl: product.imageUrl || null,
      productUrl: product.productUrl || hit.url,
      priceCents: product.priceCents ?? null,
      players: product.players ?? null,
      playtime: product.playtime ?? null,
      ageRating: product.ageRating ?? null,
    };
  } catch (error) {
    logHttpFailure("[Philibert] Barcode lookup failed", error);
    return null;
  }
}
