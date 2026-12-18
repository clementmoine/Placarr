import { load, type CheerioAPI } from "cheerio";

import { httpPost } from "@/lib/http/httpClient";
import { cleanHtmlParagraphs as cleanText } from "@/lib/text/html";

import {
  barcodesEquivalent,
  normalizeProductBarcode,
} from "@/core/identify/normalize";
import {
  albumSpecificDistinctiveTokens,
  catalogLabelSimilarity,
  hasUnrequestedVariantMarker,
  isMetadataTitleAligned,
} from "@/core/enrich/titleMatching";
import { volumeNumberFromTitle } from "@/core/enrich/titles/volumeNumber";
import { collectObjectMappingSignals } from "@/lib/dev/scrapeMappingSignals";
import { isAbortError, throwIfAborted } from "@/lib/http/abort";
import { fetchGetWithFlareFallback } from "@/lib/http/scrapeFetch";

import {
  babelioSearchEvidenceUrl,
  babelioSearchEvidence,
} from "./durableEvidence";
import { METADATA_TITLE_ALIGN_FLOOR } from "@/core/enrich/titles/identityThresholds";
import { foldDiacritics } from "@/lib/text/fold";
import {
  absoluteUrlFromBase,
  firstSchemaStringValue,
  metaContent,
  schemaNames,
  schemaNumber,
  schemaOfType,
} from "@/providers/shared/jsonLdHtml";
import { browserHeaders } from "@/lib/http/userAgents";
import { createLog } from "@/lib/log";
import { parseNumericDate } from "@/lib/text/dates";

const babelioLog = createLog("Babelio");

const BABELIO_BASE_URL = "https://www.babelio.com";
const BABELIO_SEARCH_URL = `${BABELIO_BASE_URL}/aj_recherche.php`;

const BABELIO_HEADERS = browserHeaders("html");

export type BabelioSearchHit = {
  id: string;
  title: string;
  url: string;
  authors?: string[];
  coverUrl?: string;
  copies?: number;
  ratingValue?: number;
};

export type BabelioBook = {
  id: string;
  title: string;
  sourceUrl: string;
  description?: string;
  imageUrl?: string;
  authors: string[];
  publisher?: string;
  seriesName?: string;
  seriesUrl?: string;
  seriesPosition?: number;
  barcode?: string;
  pageCount?: number;
  releaseDate?: string;
  readingAge?: string;
  tags: string[];
  ratingValue?: number;
  ratingCount?: number;
  reviewCount?: number;
  copies?: number;
};

type BabelioAjaxItem = Record<string, unknown>;

function decodeBabelioHtml(data: unknown): string {
  if (typeof data === "string") return data;
  if (Buffer.isBuffer(data)) return data.toString("latin1");
  if (data instanceof ArrayBuffer) return Buffer.from(data).toString("latin1");
  if (ArrayBuffer.isView(data)) {
    return Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString(
      "latin1",
    );
  }
  return String(data || "");
}

/** Prefer larger Amazon thumbnails; keep Babelio `/couv/` as-is. */
export function normalizeBabelioCoverUrl(
  value?: string | null,
): string | undefined {
  const absolute = absoluteUrlFromBase(BABELIO_BASE_URL, value);
  if (!absolute) return undefined;
  try {
    const url = new URL(absolute);
    if (
      /amazon\.com$/i.test(url.hostname) ||
      /media-amazon\.com$/i.test(url.hostname)
    ) {
      url.protocol = "https:";
      url.pathname = url.pathname.replace(/\._S[XY]\d+_\./i, "._SX500_.");
      return url.toString();
    }
    return url.toString();
  } catch {
    return absolute;
  }
}

function parseFrNumber(value?: string | null): number | undefined {
  const text = cleanText(value);
  if (!text) return undefined;
  const parsed = Number(text.replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(parsed) ? parsed : undefined;
}

function parseIsoDateFromFr(value?: string | null): string | undefined {
  const text = cleanText(value);
  if (!text) return undefined;
  return parseNumericDate(text) ?? text;
}

function authorName(prenoms?: unknown, nom?: unknown): string | undefined {
  const first = cleanText(String(prenoms || ""));
  const last = cleanText(String(nom || ""));
  if (first && last) return `${first} ${last}`;
  return first || last || undefined;
}

function isLivreAjaxItem(item: BabelioAjaxItem): boolean {
  return String(item.type || "").toLowerCase() === "livres";
}

export function parseBabelioAjaxHits(payload: unknown): BabelioSearchHit[] {
  if (!Array.isArray(payload)) return [];
  const hits: BabelioSearchHit[] = [];
  const seen = new Set<string>();

  for (const raw of payload) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as BabelioAjaxItem;
    if (!isLivreAjaxItem(item)) continue;

    const id = cleanText(String(item.id_oeuvre || item.id || ""));
    const title = cleanText(String(item.titre || ""));
    const path = cleanText(String(item.url || ""));
    const url = absoluteUrlFromBase(BABELIO_BASE_URL, path);
    if (!id || !title || !url) continue;
    if (seen.has(id)) continue;
    seen.add(id);

    const author = authorName(item.prenoms, item.nom);
    const copies = parseFrNumber(String(item.ca_copies ?? ""));
    const ratingValue = parseFrNumber(String(item.ca_note ?? ""));

    hits.push({
      id,
      title,
      url,
      authors: author ? [author] : undefined,
      coverUrl: normalizeBabelioCoverUrl(String(item.couverture || "")),
      copies,
      ratingValue,
    });
  }

  return hits;
}

/** HTML `/recherche.php` results — fuller titles than the AJAX autocomplete. */
/**
 * Résultats de la page de recherche : grille `.lv-item` (titre dans
 * `p.lv-title > a`), ou liens `a.titre1` de l'ancienne mise en page.
 */
export function parseBabelioHtmlSearchHits(html: string): BabelioSearchHit[] {
  const $ = load(html);
  const hits: BabelioSearchHit[] = [];
  const seen = new Set<string>();

  for (const element of $(
    'p.lv-title > a[href^="/livres/"], a.titre1[href^="/livres/"]',
  )) {
    const link = $(element);
    const path = link.attr("href") ?? "";
    const title = cleanText(link.text());
    const url = absoluteUrlFromBase(BABELIO_BASE_URL, path);
    const id = path.match(/\/(\d+)\/?$/)?.[1];
    if (!title || !url || !id || seen.has(id)) continue;
    seen.add(id);
    hits.push({ id, title, url });
  }

  return hits;
}

function isAjaxTitleTruncated(title: string): boolean {
  return /\.\.\.\s*$/.test(title) || /…\s*$/.test(title);
}

function mergeBabelioHits(...groups: BabelioSearchHit[][]): BabelioSearchHit[] {
  const merged: BabelioSearchHit[] = [];
  const seen = new Set<string>();
  for (const group of groups) {
    for (const hit of group) {
      if (seen.has(hit.id)) continue;
      seen.add(hit.id);
      merged.push(hit);
    }
  }
  return merged;
}

type Node = ReturnType<CheerioAPI>;

function nodeText(node: Node): string | undefined {
  return node.length ? cleanText(node.html()) : undefined;
}

/** Microdonnées de l'ancienne mise en page : texte, sinon `content`. */
function itempropText($: CheerioAPI, prop: string): string | undefined {
  const node = $(`[itemprop="${prop}"]`).first();
  if (!node.length) return undefined;
  return (
    (node.is("meta") ? undefined : nodeText(node)) ||
    cleanText(node.attr("content"))
  );
}

/** Cellule du tableau « Informations bibliographiques » (`table.biblio-table`). */
function biblioCell($: CheerioAPI, label: RegExp): Node {
  return $("table.biblio-table td:first-child")
    .filter((_, cell) => label.test($(cell).text().trim()))
    .first()
    .next("td");
}

function uniqueTexts($: CheerioAPI, nodes: Node): string[] {
  const out: string[] = [];
  for (const element of nodes) {
    const text = nodeText($(element));
    if (text && !out.includes(text)) out.push(text);
  }
  return out;
}

/**
 * Fiche d'un livre. Mise en page actuelle d'abord (JSON-LD `Book`, bandeau
 * de série, tableau bibliographique, résumé `#d_bio`), puis l'ancienne
 * (microdonnées `itemprop`, bloc `livre_refs`).
 */
export function parseBabelioBookPage(
  html: string,
  sourceUrl: string,
): BabelioBook | null {
  const idMatch =
    sourceUrl.match(/\/livres\/[^/]+\/(\d+)/i) ||
    html.match(/\/livres\/[^/"']+\/(\d+)/i);
  const id = idMatch?.[1];
  if (!id) return null;

  const $ = load(html);
  const book = schemaOfType($, ["book"]);

  const jsonAuthors = schemaNames(book?.author);
  const microdataAuthors = uniqueTexts(
    $,
    $('[itemprop="author"] [itemprop="name"]'),
  );
  const biblioAuthors = uniqueTexts($, biblioCell($, /^Auteurs?$/i).find("a"));
  const authors =
    jsonAuthors.length > 0
      ? jsonAuthors
      : microdataAuthors.length > 0
        ? microdataAuthors
        : biblioAuthors;

  const title =
    firstSchemaStringValue(book?.name) ||
    nodeText($("h1.book-title").first()) ||
    metaContent(html, "og:title")
      ?.replace(/\s*-\s*Babelio\s*$/i, "")
      .trim() ||
    itempropText($, "name") ||
    nodeText($('h1[class*="livre_header"]').first());
  // og:title is often "Title - Author" — strip trailing author segment when present.
  let cleanedTitle = title;
  if (cleanedTitle && authors[0]) {
    const suffix = ` - ${authors[0]}`;
    if (cleanedTitle.endsWith(suffix)) {
      cleanedTitle = cleanedTitle.slice(0, -suffix.length).trim();
    }
  }
  if (!cleanedTitle) return null;

  // Série : bandeau « One Piece · tome 1 sur 117 », sinon lien `/serie/` en gras.
  const heroSeries = $(".hero-serie-name").first();
  const legacySeriesLink = $('a[href^="/serie/"]')
    .filter((_, link) => $(link).children("b").length > 0)
    .first();
  const seriesName = heroSeries.length
    ? nodeText(heroSeries)
    : nodeText(legacySeriesLink.children("b").first());
  const seriesHref = heroSeries.length
    ? $("a.hero-serie-all").first().attr("href")
    : legacySeriesLink.attr("href");
  const seriesUrl = seriesHref
    ? absoluteUrlFromBase(BABELIO_BASE_URL, seriesHref)
    : undefined;
  const positionMatch = ($(".hero-serie-pos").first().text() || html).match(
    /tome\s+(\d+)\s+sur\s+\d+/i,
  );
  const seriesPosition = positionMatch?.[1]
    ? Number.parseInt(positionMatch[1], 10)
    : undefined;

  const refs = $('[class*="livre_refs"]').first();
  const refsText = refs.text();
  const barcodeRaw =
    firstSchemaStringValue(book?.isbn) ||
    cleanText(biblioCell($, /^(?:EAN|ISBN)$/i).text()) ||
    refsText.match(/\b(\d{10,13})\b/)?.[1];
  const barcode = barcodeRaw
    ? normalizeProductBarcode(barcodeRaw) || barcodeRaw
    : undefined;
  const pageCount =
    schemaNumber(book?.numberOfPages) ??
    parseFrNumber(cleanText(biblioCell($, /^Pages$/i).text())) ??
    parseFrNumber(refsText.match(/(\d+)\s*pages?/i)?.[1]);
  const releaseDate = parseIsoDateFromFr(
    cleanText(biblioCell($, /^Publication$/i).text())?.match(
      /\d{1,2}\/\d{1,2}\/\d{4}/,
    )?.[0] ||
      refsText.match(/(\d{1,2}\/\d{1,2}\/\d{4})/)?.[1] ||
      firstSchemaStringValue(book?.datePublished),
  );
  const publisher =
    schemaNames(book?.publisher)[0] ||
    nodeText(
      biblioCell($, /^[ÉE]diteur$/i)
        .find("a")
        .first(),
    ) ||
    nodeText(refs.find('a[href^="/editeur/"]').first());

  const summary = $("#d_bio").first().clone();
  summary.find("button").remove();
  const legacySummary = $('[itemprop="description"].livre_resume')
    .first()
    .clone();
  legacySummary
    .find('[onclick*="voir_plus"]')
    .closest("span")
    .nextAll()
    .remove();
  legacySummary.find('[onclick*="voir_plus"]').closest("span").remove();
  const description =
    nodeText(summary) ||
    nodeText(legacySummary) ||
    metaContent(html, "og:description");

  const readingAgeCell = biblioCell($, /^[ÂA]ge de lecture$/i);
  const legacyReadingAge = $("b > a")
    .filter((_, link) => {
      const before = $(link).parent()[0]?.prev;
      return (
        before?.type === "text" && /Âge de lecture\s*:\s*$/i.test(before.data)
      );
    })
    .first();
  const readingAge =
    nodeText(readingAgeCell.find("a:not(.biblio-link-secondary)").first()) ||
    nodeText(legacyReadingAge);

  const tags = uniqueTexts($, $('a[rel="tag"]'));

  const rating = book?.aggregateRating as
    | { ratingValue?: unknown; ratingCount?: unknown; reviewCount?: unknown }
    | undefined;
  const ratingValue =
    schemaNumber(rating?.ratingValue) ||
    parseFrNumber(
      $('[itemprop="aggregateRating"] [itemprop="ratingValue"]').first().text(),
    ) ||
    parseFrNumber(
      $('[itemprop="ratingValue"][content]').first().attr("content"),
    );
  const ratingCount =
    schemaNumber(rating?.ratingCount) ??
    parseFrNumber($('[itemprop="ratingCount"]').first().text());
  const reviewCount =
    schemaNumber(rating?.reviewCount) ??
    parseFrNumber($('[itemprop="reviewCount"]').first().attr("content"));

  const imageUrl =
    normalizeBabelioCoverUrl(firstSchemaStringValue(book?.image)) ||
    normalizeBabelioCoverUrl(
      $('[class*="livre_con"] img[src]').first().attr("src"),
    ) ||
    normalizeBabelioCoverUrl(metaContent(html, "og:image"));

  return {
    id,
    title: cleanedTitle,
    sourceUrl: absoluteUrlFromBase(BABELIO_BASE_URL, sourceUrl) || sourceUrl,
    description,
    imageUrl,
    authors,
    publisher,
    seriesName,
    seriesUrl,
    seriesPosition: Number.isFinite(seriesPosition)
      ? seriesPosition
      : undefined,
    barcode,
    pageCount,
    releaseDate,
    readingAge,
    tags,
    ratingValue,
    ratingCount,
    reviewCount,
  };
}

function hasUnrequestedCatalogVariant(query: string, title: string): boolean {
  const normalizedQuery = foldDiacritics(query).toLowerCase();
  const normalizedTitle = foldDiacritics(title).toLowerCase();
  const variantTerms = [
    /\bcollect'?or\b/,
    /\bhors\s*serie\b/,
    /\bintegrale\b/,
    /\bboite\b/,
  ];
  return variantTerms.some(
    (term) => term.test(normalizedTitle) && !term.test(normalizedQuery),
  );
}

/** "Astérix, tome 6 : Astérix et Cléopâtre" → album subtitle after the colon. */
function albumSubtitle(title: string): string | undefined {
  const parts = title.split(/\s*:\s*/);
  if (parts.length < 2) return undefined;
  const subtitle = parts.slice(1).join(": ").trim();
  return subtitle || undefined;
}

function isCandidateAligned(query: string, title: string): boolean {
  if (hasUnrequestedVariantMarker(query, title)) return false;
  if (hasUnrequestedCatalogVariant(query, title)) return false;
  const queryIssue = volumeNumberFromTitle(query);
  const titleIssue = volumeNumberFromTitle(title);
  if (queryIssue && titleIssue && queryIssue !== titleIssue) return false;
  if (isMetadataTitleAligned({ title }, [query], METADATA_TITLE_ALIGN_FLOOR))
    return true;
  // Name-only queries often omit "tome N" while Babelio titles encode it before
  // the album subtitle — align against that subtitle when present.
  // Skip when the query already names a specific album (Wakfu + Mines…) so a
  // volume-sibling with a different subtitle cannot win via a loose bypass.
  if (albumSpecificDistinctiveTokens(query).length >= 2) return false;
  const subtitle = albumSubtitle(title);
  if (
    subtitle &&
    isMetadataTitleAligned(
      { title: subtitle },
      [query],
      METADATA_TITLE_ALIGN_FLOOR,
    )
  ) {
    return true;
  }
  return false;
}

function rankBabelioHits(
  query: string,
  hits: BabelioSearchHit[],
): BabelioSearchHit[] {
  return hits
    .map((hit) => ({
      hit,
      score: catalogLabelSimilarity(query, hit.title),
    }))
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.hit);
}

async function fetchBabelioHtml(
  url: string,
  signal?: AbortSignal,
): Promise<string | null> {
  try {
    const response = await fetchGetWithFlareFallback(url, {
      headers: BABELIO_HEADERS,
      responseType: "arraybuffer",
      transformResponse: [(data) => data],
      timeout: 20_000,
      validateStatus: () => true,
      signal,
      flareMaxTimeoutMs: 60_000,
    });
    if (response.status >= 400) return null;
    const html = decodeBabelioHtml(response.data);
    if (!html.trim()) return null;
    return html;
  } catch (error) {
    if (isAbortError(error)) throw error;
    return null;
  }
}

async function searchBabelioHtmlHits(
  term: string,
  signal?: AbortSignal,
): Promise<BabelioSearchHit[]> {
  const trimmed = term.trim();
  if (!trimmed) return [];

  try {
    const body = new URLSearchParams({
      Recherche: trimmed,
      recherche: "",
    });
    const response = await httpPost(
      `${BABELIO_BASE_URL}/recherche.php`,
      body.toString(),
      {
        headers: {
          ...BABELIO_HEADERS,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        responseType: "arraybuffer",
        transformResponse: [(data) => data],
        timeout: 20_000,
        signal,
        validateStatus: () => true,
      },
    );
    if (response.status >= 400) return [];
    return parseBabelioHtmlSearchHits(decodeBabelioHtml(response.data));
  } catch (error) {
    if (isAbortError(error)) throw error;
    return [];
  }
}

export async function searchBabelioHits(
  term: string,
  signal?: AbortSignal,
): Promise<BabelioSearchHit[]> {
  const trimmed = term.trim();
  if (!trimmed) return [];

  const searchUrl = babelioSearchEvidenceUrl(trimmed);
  return babelioSearchEvidence.readOrSearch(searchUrl, babelioLog, async () => {
    let ajaxHits: BabelioSearchHit[] = [];
    try {
      const response = await httpPost(
        BABELIO_SEARCH_URL,
        { id_user: "", isMobile: false, term: trimmed },
        {
          headers: {
            ...BABELIO_HEADERS,
            Accept: "application/json",
            "Content-Type": "application/json",
          },
          timeout: 15_000,
          signal,
          validateStatus: () => true,
        },
      );
      if (response.status < 400) {
        ajaxHits = parseBabelioAjaxHits(response.data);
      }
    } catch (error) {
      if (isAbortError(error)) throw error;
    }

    // HTML search ranks real albums ahead of side products and keeps full titles
    // (AJAX often truncates with "…" or returns a single noisy hit).
    const htmlHits = await searchBabelioHtmlHits(trimmed, signal);
    return mergeBabelioHits(htmlHits, ajaxHits);
  });
}

export async function fetchBabelioBook(
  url: string,
  signal?: AbortSignal,
): Promise<BabelioBook | null> {
  const absolute = absoluteUrlFromBase(BABELIO_BASE_URL, url);
  if (!absolute) return null;
  const html = await fetchBabelioHtml(absolute, signal);
  if (!html) return null;
  return parseBabelioBookPage(html, absolute);
}

async function pickAlignedBook(
  query: string,
  hits: BabelioSearchHit[],
  signal?: AbortSignal,
): Promise<BabelioBook | null> {
  const candidates = rankBabelioHits(
    query,
    hits.filter(
      (hit) =>
        isAjaxTitleTruncated(hit.title) || isCandidateAligned(query, hit.title),
    ),
  );
  for (const hit of candidates.slice(0, 8)) {
    throwIfAborted(signal);
    const book = await fetchBabelioBook(hit.url, signal);
    if (!book) continue;
    if (!isCandidateAligned(query, book.title)) continue;
    if (
      book.seriesName &&
      hasUnrequestedVariantMarker(query, book.seriesName)
    ) {
      continue;
    }
    return {
      ...book,
      copies: book.copies ?? hit.copies,
      ratingValue: book.ratingValue ?? hit.ratingValue,
    };
  }
  return null;
}

export async function resolveBabelioMetadata(options: {
  name?: string;
  barcode?: string;
  lookupQueries?: string[];
  signal?: AbortSignal;
}): Promise<BabelioBook | null> {
  const { signal } = options;
  const barcode = normalizeProductBarcode(options.barcode || "");

  // Babelio's community ISBN table is noisy (wrong series ↔ EAN). Only use a
  // barcode hit when a title query is also aligned — never barcode-alone.
  const nameQueries = Array.from(
    new Set(
      [options.name, ...(options.lookupQueries || [])]
        .map((q) => String(q || "").trim())
        .filter(Boolean),
    ),
  );

  if (barcode && nameQueries.length > 0) {
    throwIfAborted(signal);
    const hits = await searchBabelioHits(barcode, signal);
    for (const hit of hits.slice(0, 4)) {
      throwIfAborted(signal);
      const book = await fetchBabelioBook(hit.url, signal);
      if (!book?.barcode) continue;
      if (!barcodesEquivalent(book.barcode, barcode)) continue;
      if (!nameQueries.some((q) => isCandidateAligned(q, book.title))) continue;
      return {
        ...book,
        copies: book.copies ?? hit.copies,
      };
    }
  }

  for (const query of nameQueries) {
    throwIfAborted(signal);
    const hits = await searchBabelioHits(query, signal);
    const book = await pickAlignedBook(query, hits, signal);
    if (book) return book;
  }

  return null;
}

export async function getBabelioSuggestions(name: string): Promise<string[]> {
  const trimmed = name.trim();
  if (!trimmed) return [];
  const hits = await searchBabelioHits(trimmed);
  const titles: string[] = [];
  const seen = new Set<string>();
  for (const hit of hits.slice(0, 8)) {
    if (!hit.title || seen.has(hit.title)) continue;
    seen.add(hit.title);
    titles.push(hit.title);
    if (titles.length >= 5) break;
  }
  return titles;
}

export async function collectBabelioMappingRawKeys(
  query: string,
): Promise<string[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const hits = await searchBabelioHits(trimmed);
  const book = hits[0] ? await fetchBabelioBook(hits[0].url) : null;
  return collectObjectMappingSignals({
    hits: hits.slice(0, 3),
    book,
  });
}
