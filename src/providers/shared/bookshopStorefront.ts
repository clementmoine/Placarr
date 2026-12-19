/**
 * Librairie en ligne « fiche JSON-LD + attributs légendés » : recherche HTML
 * dont les liens portent l'EAN, fiche lue par schema.org puis par les lignes
 * légendées (`<span class="caption title">EAN</span><span …>978…</span>` ou
 * `<p class="libelle">EAN</p><p class="info">978…</p>`).
 *
 * La source déclare son hôte, ses chemins, ses formats d'URL et ses champs en
 * plus ; la lecture, la preuve de recherche durable et la résolution par
 * code-barres ou par titre sont les mêmes pour toutes.
 */
import { load, type CheerioAPI } from "cheerio";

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
  elementLine,
  firstSchemaStringValue,
  schemaNames,
  schemaOfType,
  type JsonLdSchema,
} from "./jsonLdHtml";
import type { SearchEvidence } from "./searchEvidence";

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
  /** Chemin d'une fiche, l'EAN en groupe 1 (`/livre/978…-titre/`). */
  productPath: RegExp;
  /**
   * Liens de la page de recherche qui désignent un résultat (défaut : tous).
   * Une carte peut lier d'autres éditions par leur seul format et prix.
   */
  searchLinks?: string;
  /** Nom du site à la fin de `<title>`, retiré du titre. */
  titleSuffix: string;
  /** Titre dans le gabarit, lu quand le JSON-LD n'en donne pas. */
  titleSelector?: string;
  /** Liens auteur un par un, quand le JSON-LD les joint en un seul nom. */
  authorSelector?: string;
  /** Début d'URL des couvertures, cherché quand le JSON-LD n'en donne pas. */
  coverImageBase: string;
  /** Champs de la fiche propres à cette source. */
  extraFields?: (page: {
    schema: JsonLdSchema | undefined;
    attribute: (label: string) => string | undefined;
    /** ISBN tel qu'écrit par la page (tirets compris). */
    isbn: string | undefined;
  }) => Extra;
  evidence: Pick<SearchEvidence<BookshopSearchHit[]>, "readOrSearch">;
};

/**
 * Ligne d'attribut légendée : la légende (`.caption.title` ou `p.libelle`)
 * porte le libellé, l'élément qui la suit la valeur.
 */
function attributeValue($: CheerioAPI, label: string): string | undefined {
  const wanted = label.trim().toLowerCase();
  for (const node of $(".caption.title, p.libelle").toArray()) {
    const caption = $(node);
    if (elementLine(caption)?.toLowerCase() !== wanted) continue;
    const value = elementLine(caption.next());
    if (value) return value;
  }
  return undefined;
}

export function captionedAttributeValue(
  html: string,
  label: string,
): string | undefined {
  return attributeValue(load(html), label);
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
  /** EAN d'une URL de fiche, d'après le chemin déclaré. */
  function productUrlBarcode(url: string): string | undefined {
    try {
      const path = new URL(url).pathname.replace(/\/{2,}/g, "/");
      return path.match(spec.productPath)?.[1];
    } catch {
      return undefined;
    }
  }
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
    const $ = load(html);
    const hits: BookshopSearchHit[] = [];
    const seen = new Set<string>();

    for (const node of $(spec.searchLinks ?? "a[href]").toArray()) {
      const link = $(node);
      const productUrl = absoluteUrlFromBase(spec.baseUrl, link.attr("href"));
      if (!productUrl || seen.has(productUrl)) continue;
      const ean = productUrlBarcode(productUrl);
      if (!ean) continue;
      const barcode = normalizeProductBarcode(ean) || undefined;

      // Un lien image (vignette) porte le titre dans son `alt`.
      const title =
        elementLine(link) ||
        cleanHtmlText(link.find("img[alt]").first().attr("alt"));
      if (!title || title.length < 2) continue;
      // Liens de navigation, pas des fiches.
      if (/^(tout voir|types de|accueil)$/i.test(title)) continue;

      seen.add(productUrl);
      hits.push({ title, productUrl, barcode });
    }

    return hits;
  }

  function parseProductPage(html: string, sourceUrl: string): Product | null {
    const $ = load(html);
    const schema = schemaOfType(html);
    const attribute = (label: string) => attributeValue($, label);
    const productUrl =
      absoluteUrlFromBase(spec.baseUrl, sourceUrl) || sourceUrl;

    const title =
      firstSchemaStringValue(schema?.name) ||
      (spec.titleSelector
        ? elementLine($(spec.titleSelector).first())
        : undefined) ||
      cleanHtmlText($("title").first().text().replace(titleSuffix, ""));
    if (!title) return null;

    const isbn = firstSchemaStringValue(schema?.isbn) || attribute("ISBN");
    const barcode =
      normalizeProductBarcode(attribute("EAN")) ||
      normalizeProductBarcode(isbn) ||
      normalizeProductBarcode(productUrlBarcode(productUrl));

    const pageCount = Number.parseInt(
      (
        attribute("Nombre de pages") ||
        firstSchemaStringValue(schema?.numberOfPages) ||
        ""
      ).replace(/\D+/g, ""),
      10,
    );

    const listedAuthors: string[] = [];
    if (spec.authorSelector) {
      for (const node of $(spec.authorSelector).toArray()) {
        const name = elementLine($(node));
        if (name && !listedAuthors.includes(name)) listedAuthors.push(name);
      }
    }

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
      authors: listedAuthors.length
        ? listedAuthors
        : schemaNames(schema?.author),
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

    return spec.evidence.readOrSearch(url, log, async () => {
      const page = await fetchPage(url, options.signal);
      return page ? parseSearchHits(page.html) : [];
    });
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
