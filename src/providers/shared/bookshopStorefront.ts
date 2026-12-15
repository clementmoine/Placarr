/**
 * Librairie en ligne « fiche JSON-LD + attributs légendés » : recherche HTML
 * dont les liens portent l'EAN, fiche lue par schema.org puis par les lignes
 * `<span class="caption title">EAN</span><span …>978…</span>`.
 *
 * La source déclare son hôte, ses chemins, ses formats d'URL et ses champs en
 * plus ; la lecture, la preuve de recherche durable et la résolution par
 * code-barres ou par titre sont les mêmes pour toutes.
 */
import { resolveRetailerProduct } from "@/core/commerce/retailer/productLookup";
import {
  retailerProductBarcodeConfirmed,
  retailerProductMatchesBarcode,
} from "@/core/commerce/retailer/productUrl";
import {
  barcodesEquivalent,
  normalizeProductBarcode,
} from "@/core/identify/normalize";
import { fetchHtmlDocument } from "@/lib/http/htmlPage";
import { browserHeaders } from "@/lib/http/userAgents";
import { createLog } from "@/lib/log";
import { parseEuroPriceCents } from "@/lib/money/parsePrice";
import { escapeRegExp } from "@/lib/text/regex";

import {
  absoluteUrlFromBase,
  cleanHtmlText,
  firstSchemaStringValue,
  schemaNames,
  schemaOfType,
  type JsonLdSchema,
} from "./jsonLdHtml";

export type BookshopSearchHit = {
  title: string;
  productUrl: string;
  barcode?: string;
  coverUrl?: string;
  priceCents?: number;
};

export type BookshopProduct = {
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
};

type RequestOptions = { signal?: AbortSignal };

export type BookshopStorefrontSpec<Extra extends object> = {
  /** Préfixe des lignes de journal. */
  logScope: string;
  baseUrl: string;
  search: { path: string; param: string };
  /** Premiers segments d'URL des fiches (`livres`, `ebooks`…). */
  productSections: readonly string[];
  /** Motif (source d'expression régulière) d'un suffixe `_…` après l'EAN. */
  editionSuffix: string;
  /** Nom du site à la fin de `<title>`, retiré du titre. */
  titleSuffix: string;
  /** Titre dans le gabarit (groupe 1) quand JSON-LD et `<title>` manquent. */
  titleFallback?: RegExp;
  /** Début d'URL des couvertures, cherché quand le JSON-LD n'en donne pas. */
  coverImageBase: string;
  /** Champs de la fiche propres à cette source. */
  extraFields?: (page: {
    schema: JsonLdSchema | undefined;
    attribute: (label: string) => string | undefined;
    /** ISBN tel qu'écrit par la page (tirets compris). */
    isbn: string | undefined;
  }) => Extra;
  evidence: {
    read(searchUrl: string): Promise<BookshopSearchHit[] | null>;
    promote(searchUrl: string, hits: BookshopSearchHit[]): Promise<void>;
  };
};

/** Ligne d'attribut : `<span class="caption title">EAN</span><span …>978…</span>`. */
export function captionedAttributeValue(
  html: string,
  label: string,
): string | undefined {
  const match = html.match(
    new RegExp(
      `caption\\s+title[^>]*>\\s*${escapeRegExp(label)}\\s*<\\/span>\\s*<span[^>]*>\\s*([^<]+)`,
      "i",
    ),
  );
  return cleanHtmlText(match?.[1]);
}

/** `JJ/MM/AAAA` → `AAAA-MM-JJ` ; autre écriture rendue telle quelle. */
function isoFromFrenchDate(raw: string | undefined): string | undefined {
  const match = raw?.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  return match ? `${match[3]}-${match[2]}-${match[1]}` : raw;
}

export function createBookshopStorefront<Extra extends object = object>(
  spec: BookshopStorefrontSpec<Extra>,
) {
  type Product = BookshopProduct & Extra;

  const log = createLog(spec.logScope);
  const headers = browserHeaders("html");
  const sections = spec.productSections.map(escapeRegExp).join("|");
  const eanInUrl = `-(\\d{10,13})(?:_${spec.editionSuffix})*\\.html`;
  const productUrlBarcode = new RegExp(`${eanInUrl}(?:[?#]|$)`, "i");
  const productLink = new RegExp(
    `<a[^>]+href=["']([^"']*\\/(?:${sections})\\/[^"']*${eanInUrl})["'][^>]*>([\\s\\S]*?)<\\/a>`,
    "gi",
  );
  const productSlug = new RegExp(`\\/(?:${sections})\\/(.+)-\\d{10,13}`, "i");
  const titleSuffix = new RegExp(
    `\\s*[|\\-–—]\\s*${escapeRegExp(spec.titleSuffix)}\\s*$`,
    "i",
  );
  const coverImage = new RegExp(
    `${escapeRegExp(spec.coverImageBase)}[^"'>\\s]+`,
    "i",
  );

  function searchUrl(query: string): string {
    const params = new URLSearchParams({ [spec.search.param]: query.trim() });
    return `${spec.baseUrl}${spec.search.path}?${params.toString()}`;
  }

  function parseSearchHits(html: string): BookshopSearchHit[] {
    const hits: BookshopSearchHit[] = [];
    const seen = new Set<string>();

    for (const match of html.matchAll(productLink)) {
      const productUrl = absoluteUrlFromBase(spec.baseUrl, match[1]);
      const barcode = normalizeProductBarcode(match[2]) || undefined;
      if (!productUrl || seen.has(productUrl)) continue;

      const title =
        cleanHtmlText(match[3].replace(/<[^>]+>/g, " ")) ||
        cleanHtmlText(match[1].match(productSlug)?.[1]?.replace(/-/g, " "));
      if (!title || title.length < 2) continue;
      // Liens de navigation, pas des fiches.
      if (/^(tout voir|types de|accueil)$/i.test(title)) continue;

      seen.add(productUrl);
      hits.push({ title, productUrl, barcode });
    }

    return hits;
  }

  function parseProductPage(html: string, sourceUrl: string): Product | null {
    const schema = schemaOfType(html);
    const attribute = (label: string) => captionedAttributeValue(html, label);
    const productUrl =
      absoluteUrlFromBase(spec.baseUrl, sourceUrl) || sourceUrl;

    const title =
      firstSchemaStringValue(schema?.name) ||
      cleanHtmlText(
        html
          .match(/<title[^>]*>([^<]+)<\/title>/i)?.[1]
          ?.replace(titleSuffix, ""),
      ) ||
      (spec.titleFallback
        ? cleanHtmlText(html.match(spec.titleFallback)?.[1])
        : undefined);
    if (!title) return null;

    const isbn = firstSchemaStringValue(schema?.isbn) || attribute("ISBN");
    const barcode =
      normalizeProductBarcode(attribute("EAN")) ||
      normalizeProductBarcode(isbn) ||
      normalizeProductBarcode(productUrl.match(productUrlBarcode)?.[1]);

    const pageCount = Number.parseInt(
      (
        attribute("Nombre de pages") ||
        firstSchemaStringValue(schema?.numberOfPages) ||
        ""
      ).replace(/\D+/g, ""),
      10,
    );

    const offer =
      schema?.offers && typeof schema.offers === "object"
        ? (schema.offers as { price?: unknown })
        : undefined;

    const product: BookshopProduct = {
      title,
      productUrl,
      barcode: barcode || undefined,
      description: firstSchemaStringValue(schema?.description),
      coverUrl: absoluteUrlFromBase(
        spec.baseUrl,
        firstSchemaStringValue(schema?.image) || html.match(coverImage)?.[0],
      ),
      authors: schemaNames(schema?.author),
      publisher:
        firstSchemaStringValue(
          schema?.publisher && typeof schema.publisher === "object"
            ? (schema.publisher as { name?: unknown }).name
            : schema?.publisher,
        ) || attribute("Éditeur"),
      pageCount: pageCount > 0 ? pageCount : undefined,
      releaseDate:
        firstSchemaStringValue(schema?.datePublished) ||
        isoFromFrenchDate(attribute("Date de parution")),
      priceCents:
        parseEuroPriceCents(
          offer?.price as string | number | null | undefined,
        ) || parseEuroPriceCents(html.match(/(\d+[.,]\d{2})\s*€/)?.[1]),
    };
    return {
      ...product,
      ...spec.extraFields?.({ schema, attribute, isbn }),
    } as Product;
  }

  function fetchPage(url: string, signal?: AbortSignal) {
    return fetchHtmlDocument(url, {
      headers,
      timeoutMs: 20_000,
      flare: true,
      flareMaxTimeoutMs: 35_000,
      signal,
    });
  }

  async function fetchProduct(
    productUrl: string,
    options: RequestOptions = {},
  ): Promise<Product | null> {
    const absolute = absoluteUrlFromBase(spec.baseUrl, productUrl);
    if (!absolute) return null;
    const page = await fetchPage(absolute, options.signal);
    return page ? parseProductPage(page.html, page.finalUrl) : null;
  }

  async function searchHits(
    query: string,
    options: RequestOptions = {},
  ): Promise<BookshopSearchHit[]> {
    const trimmed = query.trim();
    if (!trimmed) return [];
    const url = searchUrl(trimmed);

    const fromEvidence = await spec.evidence.read(url);
    if (fromEvidence) {
      log.info(`Search evidence hit for ${url}`);
      return fromEvidence;
    }

    const page = await fetchPage(url, options.signal);
    if (!page) return [];
    const hits = parseSearchHits(page.html);
    await spec.evidence.promote(url, hits);
    return hits;
  }

  async function fetchByBarcode(
    barcode: string,
    options: RequestOptions = {},
  ): Promise<Product | null> {
    const normalized = normalizeProductBarcode(barcode);
    if (!normalized) return null;

    const hits = await searchHits(normalized, options);
    const preferred =
      hits.find(
        (hit) => hit.barcode && barcodesEquivalent(hit.barcode, normalized),
      ) ||
      hits.find((hit) =>
        retailerProductBarcodeConfirmed(
          hit.productUrl,
          hit.barcode,
          normalized,
        ),
      );
    if (!preferred) return null;

    const product = await fetchProduct(preferred.productUrl, options);
    return product && retailerProductMatchesBarcode(product, normalized)
      ? product
      : null;
  }

  function resolveMetadata(input: {
    name?: string | null;
    barcode?: string | null;
    lookupQueries?: string[];
    signal?: AbortSignal;
  }): Promise<Product | null> {
    return resolveRetailerProduct<Product>(input, {
      fetchByBarcode,
      searchHits,
      fetchProduct,
    });
  }

  return {
    searchUrl,
    parseSearchHits,
    parseProductPage,
    fetchProduct,
    searchHits,
    fetchByBarcode,
    resolveMetadata,
  };
}
