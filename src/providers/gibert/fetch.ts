import { load, type CheerioAPI } from "cheerio";

import { normalizeProductBarcode } from "@/core/identify/normalize";
import { retailerProductBarcodeConfirmed } from "@/core/commerce/retailer/productUrl";
import { acceptRetailerCatalogCandidate } from "@/core/commerce/retailer/metadataLookup";
import { throwIfAborted } from "@/lib/http/abort";
import { fetchHtmlPage } from "@/lib/http/htmlPage";
import { collectObjectMappingSignals } from "@/lib/dev/scrapeMappingSignals";
import { isMissingArtImageUrl } from "@/core/enrich/media/coverPlaceholder";
import { cleanHtmlParagraphs } from "@/lib/text/html";
import {
  absoluteUrlFromBase,
  elementLine,
  firstSchemaStringValue,
  metaContent,
  type JsonLdSchema,
  parseJsonLdBlocks,
  schemaTypes,
  schemaNames,
} from "@/providers/shared/jsonLdHtml";

import { gibertSearchEvidence } from "./durableEvidence";
import { parseEuroPriceCents } from "@/lib/money/parsePrice";
import { browserHeaders } from "@/lib/http/userAgents";
import { createLog } from "@/lib/log";

const gibertLog = createLog("Gibert");

const GIBERT_BASE_URL = "https://www.gibert.com";

export type GibertSearchHit = {
  title: string;
  productUrl: string;
  barcode?: string;
  coverUrl?: string;
  priceCents?: number;
};

export type GibertProduct = {
  title: string;
  productUrl: string;
  barcode?: string;
  description?: string;
  coverUrl?: string;
  authors: string[];
  publisher?: string;
  pageCount?: number;
  releaseDate?: string;
  priceCents?: number;
  condition?: "new" | "used";
};

export function gibertSearchUrl(query: string): string {
  const params = new URLSearchParams({ q: String(query || "").trim() });
  return `${GIBERT_BASE_URL}/catalogsearch/result/?${params.toString()}`;
}

/** Valeur d'une ligne du tableau « Plus d'information » (`data-th`). */
function attributeValue($: CheerioAPI, label: string): string | undefined {
  const cell = $("td[data-th]")
    .toArray()
    .find((node) => $(node).attr("data-th")?.trim() === label);
  if (cell) return elementLine($(cell));
  const header = $("th")
    .toArray()
    .find((node) => elementLine($(node)) === label);
  return header ? elementLine($(header).next("td")) : undefined;
}

export function parseGibertSearchHits(html: string): GibertSearchHit[] {
  const $ = load(html);
  const hits: GibertSearchHit[] = [];
  const seen = new Set<string>();

  for (const node of $("a.product-item-link[href]").toArray()) {
    const link = $(node);
    const url = absoluteUrlFromBase(GIBERT_BASE_URL, link.attr("href"));
    const title = elementLine(link);
    if (!url || !title || seen.has(url)) continue;
    seen.add(url);
    const barcode =
      normalizeProductBarcode(url.match(/(\d{13})/)?.[1] || "") || undefined;
    hits.push({ title, productUrl: url, barcode });
  }

  // Pas de repli sur « tout lien .html » : une page sans résultat ne porte
  // que le menu, les promotions et des produits mis en avant.
  return hits;
}

/** Rôle écrit après le lien d'un contributeur : « (Traducteur) ». */
function contributorRole(link: ReturnType<CheerioAPI>): string {
  const next = link[0]?.nextSibling;
  const text = next && "data" in next ? String(next.data) : "";
  return text.match(/^\s*\(([^)]+)\)/)?.[1]?.trim() ?? "";
}

/**
 * Contributeurs de la fiche (`p.product-contrib`) : scénariste, illustrateur,
 * auteur principal… La traduction n'est pas l'œuvre de l'auteur.
 */
function contributorNames($: CheerioAPI): string[] {
  const names = $('p.product-contrib a[href*="/personne/"]')
    .toArray()
    .map((node) => $(node))
    .filter((link) => !/traduct/i.test(contributorRole(link)))
    .map((link) => elementLine(link))
    .filter((name): name is string => Boolean(name));
  return [...new Set(names)];
}

/** Jaquette de la fiche, sans l'image « no_image » de Magento. */
function coverCandidate(url?: string): string | undefined {
  return url && !isMissingArtImageUrl(url) ? url : undefined;
}

export function parseGibertProductPage(
  html: string,
  productUrl: string,
): GibertProduct | null {
  const $ = load(html);
  const blocks = parseJsonLdBlocks($);
  const product =
    blocks.find((block) =>
      schemaTypes(block["@type"]).some((type) => /product|book/i.test(type)),
    ) || null;

  const title =
    firstSchemaStringValue(product?.name) ||
    elementLine($("h1.page-title").first()) ||
    elementLine($("title").first())?.replace(/\s*[|\-–—]\s*Gibert.*$/i, "");
  if (!title) return null;

  const barcode =
    normalizeProductBarcode(
      firstSchemaStringValue(product?.gtin13 || product?.isbn),
    ) ||
    normalizeProductBarcode(attributeValue($, "EAN") || "") ||
    normalizeProductBarcode(attributeValue($, "ISBN") || "") ||
    normalizeProductBarcode(productUrl.match(/(\d{13})/)?.[1] || "") ||
    undefined;

  const schemaAuthors = schemaNames(product?.author);
  const authors = schemaAuthors.length ? schemaAuthors : contributorNames($);
  const publisher =
    firstSchemaStringValue(
      product?.publisher && typeof product.publisher === "object"
        ? (product.publisher as { name?: unknown }).name
        : product?.publisher,
    ) || attributeValue($, "Éditeur");

  const offer =
    product?.offers && typeof product.offers === "object"
      ? (product.offers as JsonLdSchema)
      : null;
  const priceCents =
    parseEuroPriceCents(offer?.price as string | number | null | undefined) ||
    // Option cochée du bloc d'achat (« Neuf - 10,99 € ») : les offres
    // d'occasion en microdonnées viennent après.
    parseEuroPriceCents(
      elementLine(
        $("#product-options-wrapper .price, .product-add-form .price").first(),
      ),
    );

  const conditionText = String(
    offer?.itemCondition || attributeValue($, "État") || "",
  );
  const condition = /occasion|used/i.test(conditionText || "")
    ? "used"
    : priceCents
      ? "new"
      : undefined;

  const pageCountRaw =
    attributeValue($, "Nombre de pages") ||
    firstSchemaStringValue(product?.numberOfPages);
  const pageCount = pageCountRaw
    ? Number.parseInt(pageCountRaw.replace(/\D+/g, ""), 10)
    : undefined;

  return {
    title,
    productUrl: absoluteUrlFromBase(GIBERT_BASE_URL, productUrl) || productUrl,
    barcode,
    description:
      firstSchemaStringValue(product?.description) ||
      cleanHtmlParagraphs(
        $(".product.attribute.description .value").first().html(),
      ),
    coverUrl: absoluteUrlFromBase(
      GIBERT_BASE_URL,
      coverCandidate(firstSchemaStringValue(product?.image)) ||
        coverCandidate(metaContent(html, "og:image")) ||
        coverCandidate($("img.gallery-placeholder__image").first().attr("src")),
    ),
    authors,
    publisher,
    pageCount:
      Number.isFinite(pageCount) && pageCount && pageCount > 0
        ? pageCount
        : undefined,
    releaseDate: firstSchemaStringValue(product?.datePublished),
    priceCents,
    condition,
  };
}

const HTML_PAGE = {
  headers: browserHeaders("html"),
  timeoutMs: 25_000,
  flareMaxTimeoutMs: 35_000,
  flare: true,
} as const;

function fetchHtml(url: string, signal?: AbortSignal) {
  return fetchHtmlPage(url, { ...HTML_PAGE, signal });
}

export async function searchGibertHits(
  query: string,
  signal?: AbortSignal,
): Promise<GibertSearchHit[]> {
  const trimmed = String(query || "").trim();
  if (!trimmed) return [];
  const searchUrl = gibertSearchUrl(trimmed);

  return gibertSearchEvidence.readOrSearch(searchUrl, gibertLog, async () => {
    const html = await fetchHtml(searchUrl, signal);
    if (!html) return [];
    return parseGibertSearchHits(html);
  });
}

export async function fetchGibertProduct(
  url: string,
  signal?: AbortSignal,
): Promise<GibertProduct | null> {
  const absolute = absoluteUrlFromBase(GIBERT_BASE_URL, url);
  if (!absolute) return null;
  const html = await fetchHtml(absolute, signal);
  return html ? parseGibertProductPage(html, absolute) : null;
}

export async function resolveGibertMetadata(options: {
  name?: string;
  barcode?: string;
  lookupQueries?: string[];
  signal?: AbortSignal;
}): Promise<GibertProduct | null> {
  const { signal } = options;
  const barcode = normalizeProductBarcode(options.barcode || "");
  const queries = Array.from(
    new Set(
      [barcode, options.name, ...(options.lookupQueries || [])]
        .map((q) => String(q || "").trim())
        .filter(Boolean),
    ),
  );

  for (const query of queries) {
    throwIfAborted(signal);
    const hits = await searchGibertHits(query, signal);
    for (const hit of hits.slice(0, 8)) {
      throwIfAborted(signal);
      const product = await fetchGibertProduct(hit.productUrl, signal);
      if (!product?.title) continue;

      if (barcode) {
        if (
          !retailerProductBarcodeConfirmed(
            product.productUrl,
            product.barcode,
            barcode,
          )
        ) {
          continue;
        }
        return product;
      }

      if (
        acceptRetailerCatalogCandidate({
          requestedName: query,
          searchQuery: query,
          catalogTitle: product.title,
        })
      ) {
        return product;
      }
    }
  }

  return null;
}

export async function collectGibertMappingRawKeys(
  query?: string | null,
): Promise<string[]> {
  const trimmed = String(query || "").trim();
  if (!trimmed) return [];
  const hits = await searchGibertHits(trimmed);
  const product = hits[0] ? await fetchGibertProduct(hits[0].productUrl) : null;
  return collectObjectMappingSignals({ hits: hits.slice(0, 3), product });
}
