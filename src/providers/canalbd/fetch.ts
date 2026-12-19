import { load, type CheerioAPI } from "cheerio";

import {
  barcodesEquivalent,
  normalizeProductBarcode,
} from "@/core/identify/normalize";
import { collectObjectMappingSignals } from "@/lib/dev/scrapeMappingSignals";
import { throwIfAborted } from "@/lib/http/abort";
import { fetchHtmlDocument } from "@/lib/http/htmlPage";
import {
  absoluteUrlFromBase,
  elementLine,
  metaContent,
} from "@/providers/shared/jsonLdHtml";

import { canalbdSearchEvidence } from "./durableEvidence";
import { cleanHtmlLine as cleanText } from "@/lib/text/html";
import { isCandidateAligned } from "@/providers/shared/bdRetailerMatch";
import { parseEuroPriceCents } from "@/lib/money/parsePrice";
import { browserHeaders } from "@/lib/http/userAgents";
import { createLog } from "@/lib/log";

const canalBDLog = createLog("Canal BD");

const CANALBD_BASE_URL = "https://www.canalbd.net";

export type CanalbdSearchHit = {
  id: string;
  title: string;
  url: string;
  coverUrl?: string;
};

export type CanalbdArticle = {
  id: string;
  title: string;
  sourceUrl: string;
  description?: string;
  imageUrl?: string;
  authors: string[];
  publisher?: string;
  seriesName?: string;
  seriesUrl?: string;
  barcode?: string;
  releaseDate?: string;
  pageCount?: number;
  priceCents?: number;
  ratingValue?: number;
  ratingCount?: number;
};

/** Valeur d'une ligne « Libellé : valeur » de la fiche (`<li>`). */
function listValue($: CheerioAPI, label: string): string | undefined {
  const prefix = label.toLowerCase();
  for (const node of $("li").toArray()) {
    const line = elementLine($(node));
    const colon = line?.indexOf(":") ?? -1;
    if (!line || colon < 0) continue;
    if (line.slice(0, colon).trim().toLowerCase() !== prefix) continue;
    return cleanText(line.slice(colon + 1)) || undefined;
  }
  return undefined;
}

function articleIdFromUrl(url: string): string | undefined {
  return url.match(/\/articles\/[^/]*-(\d+)\/?/i)?.[1];
}

export function canalbdSearchUrl(query: string): string {
  const params = new URLSearchParams({ q: query.trim() });
  return `${CANALBD_BASE_URL}/recherche/?${params.toString()}`;
}

export function canalbdOffersUrl(articleId: string): string {
  return `${CANALBD_BASE_URL}/articles/view/${articleId}/offers/?availability=1`;
}

export function looksLikeCanalbdArticlePage(html: string): boolean {
  return Boolean(
    metaContent(html, "isbn") ||
    load(html)('[itemprop="isbn"]').length > 0 ||
    (metaContent(html, "og:type") === "product" && html.match(/EAN13\s*:/i)),
  );
}

export function parseCanalbdSearchHits(html: string): CanalbdSearchHit[] {
  if (looksLikeCanalbdArticlePage(html)) return [];

  const $ = load(html);
  const hits: CanalbdSearchHit[] = [];
  const seen = new Set<string>();

  // Le menu du site porte ~30 cartes promo (`card-booksm`) avant les
  // résultats, rangés sous `section#content` : on ne lit que celui-ci.
  const within = $("#content").length ? "#content " : "";
  const cards = $(`${within}article.card-booksm, ${within}article.card-book`);
  for (const node of cards.toArray()) {
    const card = $(node);
    const href = card
      .find('a[href^="/articles/"]')
      .first()
      .attr("href")
      ?.split("#")[0];
    const url = absoluteUrlFromBase(CANALBD_BASE_URL, href);
    const id = href ? articleIdFromUrl(href) : undefined;
    // Titre en clair dans la carte courte ; la carte longue le découpe en
    // série + sous-titre, son alt « couverture de '…' » le porte entier.
    const titleNode = card.find('[class^="title"]').first();
    const alt = card
      .find("img[alt]")
      .first()
      .attr("alt")
      ?.replace(/^(?:couverture de '|Image de )/i, "")
      .replace(/'$/, "");
    const title =
      (titleNode.children().length === 0
        ? cleanText(titleNode.text())
        : undefined) || cleanText(alt);
    const coverUrl = card
      .find('img[src^="https://canalbd.b-cdn.net"]')
      .first()
      .attr("src");
    if (!id || !title || !url || seen.has(id)) continue;
    seen.add(id);
    hits.push({ id, title, url, coverUrl });
  }

  return hits;
}

export function parseCanalbdArticlePage(
  html: string,
  sourceUrl: string,
): CanalbdArticle | null {
  if (/introuvable/i.test(html) && !metaContent(html, "isbn")) {
    return null;
  }

  const $ = load(html);
  const id =
    articleIdFromUrl(sourceUrl) ||
    $('[id^="product-"]')
      .first()
      .attr("id")
      ?.match(/^product-(\d+)$/)?.[1] ||
    html.match(/\/articles\/view\/(\d+)\//i)?.[1];
  if (!id) return null;

  const title = elementLine($("h1").first()) || metaContent(html, "og:title");
  if (!title) return null;

  const authors: string[] = [];
  for (const node of $('a[href^="/personnes/"]').toArray()) {
    const name = elementLine($(node));
    if (name && !authors.includes(name)) authors.push(name);
  }

  const seriesLink = $('a[href^="/series/"]').first();
  const seriesHref = seriesLink.attr("href");
  const seriesName =
    elementLine(seriesLink) ||
    cleanText(
      seriesHref?.match(/\/series\/([^-/]+)/i)?.[1]?.replace(/-/g, " "),
    );
  const seriesUrl = absoluteUrlFromBase(CANALBD_BASE_URL, seriesHref);

  const barcode = normalizeProductBarcode(
    metaContent(html, "isbn") ||
      listValue($, "EAN13") ||
      html.match(/EAN13\s*:\s*(\d{13})/i)?.[1] ||
      "",
  );

  const pageCountRaw =
    metaContent(html, "numberOfPages") || listValue($, "Nombre de pages");
  const pageCount = pageCountRaw ? Number(pageCountRaw) : undefined;

  const ratingValueRaw = metaContent(html, "ratingValue");
  const ratingCountRaw = metaContent(html, "reviewCount");
  const ratingValue = ratingValueRaw ? Number(ratingValueRaw) : undefined;
  const ratingCount = ratingCountRaw ? Number(ratingCountRaw) : undefined;

  return {
    id,
    title,
    sourceUrl: absoluteUrlFromBase(CANALBD_BASE_URL, sourceUrl) || sourceUrl,
    description: metaContent(html, "og:description"),
    imageUrl: metaContent(html, "og:image"),
    authors,
    publisher: listValue($, "Éditeur") || listValue($, "Editeur"),
    seriesName,
    seriesUrl,
    barcode: barcode || undefined,
    releaseDate:
      metaContent(html, "datePublished") || listValue($, "Date de parution"),
    pageCount: pageCount && Number.isFinite(pageCount) ? pageCount : undefined,
    ratingValue:
      ratingValue && Number.isFinite(ratingValue) ? ratingValue : undefined,
    ratingCount:
      ratingCount && Number.isFinite(ratingCount) ? ratingCount : undefined,
  };
}

export function parseCanalbdOffersPrice(html: string): number | undefined {
  return parseEuroPriceCents(
    elementLine(load(html)(".product-offer-price-value").first()) ||
      html.match(/Neuf\s*:[\s\S]{0,120}?(\d+[.,]\d{2}\s*€)/i)?.[1],
  );
}

const HTML_PAGE = {
  headers: browserHeaders("html"),
  timeoutMs: 20_000,
  maxRedirects: 5,
  flare: true,
} as const;

function fetchHtml(url: string, signal?: AbortSignal) {
  return fetchHtmlDocument(url, { ...HTML_PAGE, signal });
}

export async function searchCanalbdHits(
  query: string,
  signal?: AbortSignal,
): Promise<CanalbdSearchHit[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const searchUrl = canalbdSearchUrl(trimmed);

  return canalbdSearchEvidence.readOrSearch(searchUrl, canalBDLog, async () => {
    const fetched = await fetchHtml(searchUrl, signal);
    if (!fetched) return [];

    let hits: CanalbdSearchHit[];
    if (looksLikeCanalbdArticlePage(fetched.html)) {
      const article = parseCanalbdArticlePage(fetched.html, fetched.finalUrl);
      if (!article) return [];
      hits = [
        {
          id: article.id,
          title: article.title,
          url: article.sourceUrl,
          coverUrl: article.imageUrl,
        },
      ];
    } else {
      hits = parseCanalbdSearchHits(fetched.html);
    }

    return hits;
  });
}

export async function fetchCanalbdArticle(
  url: string,
  signal?: AbortSignal,
): Promise<CanalbdArticle | null> {
  const absolute = absoluteUrlFromBase(CANALBD_BASE_URL, url);
  if (!absolute) return null;
  const fetched = await fetchHtml(absolute, signal);
  if (!fetched) return null;
  const article = parseCanalbdArticlePage(fetched.html, fetched.finalUrl);
  if (!article) return null;

  const offers = await fetchHtml(canalbdOffersUrl(article.id), signal);
  if (offers) {
    article.priceCents = parseCanalbdOffersPrice(offers.html);
  }
  return article;
}

export async function resolveCanalbdMetadata(options: {
  name?: string;
  barcode?: string;
  lookupQueries?: string[];
  signal?: AbortSignal;
}): Promise<CanalbdArticle | null> {
  const { signal } = options;
  const queries = Array.from(
    new Set(
      [options.name, ...(options.lookupQueries || [])]
        .map((q) => String(q || "").trim())
        .filter(Boolean),
    ),
  );
  const barcode = normalizeProductBarcode(options.barcode || "");

  if (barcode) {
    throwIfAborted(signal);
    const hits = await searchCanalbdHits(barcode, signal);
    for (const hit of hits.slice(0, 4)) {
      throwIfAborted(signal);
      const article = await fetchCanalbdArticle(hit.url, signal);
      if (!article?.barcode) continue;
      if (!barcodesEquivalent(article.barcode, barcode)) continue;
      if (
        queries.length === 0 ||
        queries.some((q) => isCandidateAligned(q, article.title))
      ) {
        return article;
      }
    }
    if (queries.length === 0) return null;
  }

  for (const query of queries) {
    throwIfAborted(signal);
    const hits = await searchCanalbdHits(query, signal);
    for (const hit of hits.slice(0, 8)) {
      if (!isCandidateAligned(query, hit.title)) continue;
      throwIfAborted(signal);
      const article = await fetchCanalbdArticle(hit.url, signal);
      if (!article) continue;
      if (!isCandidateAligned(query, article.title)) continue;
      if (
        barcode &&
        article.barcode &&
        !barcodesEquivalent(article.barcode, barcode)
      ) {
        continue;
      }
      return article;
    }
  }

  return null;
}

export async function getCanalbdSuggestions(name: string): Promise<string[]> {
  const hits = await searchCanalbdHits(name);
  return hits.slice(0, 5).map((hit) => hit.title);
}

export async function collectCanalbdMappingRawKeys(
  query: string,
): Promise<string[]> {
  const hits = await searchCanalbdHits(query);
  const article = hits[0] ? await fetchCanalbdArticle(hits[0].url) : null;
  return collectObjectMappingSignals({ hits: hits.slice(0, 3), article });
}
