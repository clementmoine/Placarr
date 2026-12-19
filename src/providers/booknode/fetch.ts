import {
  hasUnrequestedVariantMarker,
  isMetadataTitleAligned,
  metadataTitleSimilarity,
} from "@/core/enrich/titleMatching";
import { volumeNumberFromTitle } from "@/core/enrich/titles/volumeNumber";
import { normalizeProductBarcode } from "@/core/identify/normalize";
import { fetchHtmlPage } from "@/lib/http/htmlPage";
import { throwIfAborted } from "@/lib/http/abort";
import { load } from "cheerio";

import {
  collectMarkdownMappingSignals,
  mergeMappingSignalSets,
} from "@/lib/dev/scrapeMappingSignals";
import { booknodeCoverMediaKey, normalizeBooknodeCoverUrl } from "./coverUrl";
import { booknodeSearchEvidence } from "./durableEvidence";
import { METADATA_TITLE_ALIGN_FLOOR } from "@/core/enrich/titles/identityThresholds";
import { foldDiacritics } from "@/lib/text/fold";
import {
  absoluteUrlFromBase,
  firstSchemaStringValue as firstSchemaValue,
  metaContent,
  parseJsonLdBlocks,
  schemaNames,
  schemaNumber as parseNumber,
  schemaTypes,
  elementLine,
} from "@/providers/shared/jsonLdHtml";
import {
  cleanHtmlParagraphs as cleanText,
  decodeHtmlEntities,
} from "@/lib/text/html";
import { parseEuroPriceCents } from "@/lib/money/parsePrice";
import { browserHeaders } from "@/lib/http/userAgents";
import { escapeRegExp } from "@/lib/text/regex";
import { createLog } from "@/lib/log";

const booknodeLog = createLog("Booknode");

export interface BooknodeBook {
  id?: string;
  title: string;
  sourceUrl: string;
  imageUrl?: string;
  /** Additional cover URLs from the /covers gallery page. */
  coverImages?: string[];
  description?: string;
  authors?: string[];
  publisher?: string;
  genres?: string[];
  barcode?: string;
  releaseDate?: string;
  pageCount?: number;
  ratingValue?: number;
  ratingCount?: number;
  reviewCount?: number;
  seriesName?: string;
  seriesUrl?: string;
  seriesPosition?: number;
  /** Affiliate buy links scraped from the book page (neuf / occasion). */
  priceOffers?: BooknodePriceOffer[];
}

export type BooknodePriceCondition = "new" | "used" | "unknown";

export interface BooknodePriceOffer {
  retailer: string;
  priceCents: number;
  condition: BooknodePriceCondition;
  url: string;
}

type BooknodeSearchCandidate = {
  title: string;
  url: string;
};

/** Rank aligned SearchYield hits — detail GET only for the winner. */
export function pickBestBooknodeSearchCandidate(
  candidates: BooknodeSearchCandidate[],
  query: string,
): BooknodeSearchCandidate | null {
  const aligned = candidates.filter((candidate) =>
    isCandidateAligned(query, candidate.title),
  );
  if (aligned.length === 0) return null;
  if (aligned.length === 1) return aligned[0] ?? null;

  let best: BooknodeSearchCandidate | null = null;
  let bestScore = -1;
  for (const candidate of aligned) {
    const score = metadataTitleSimilarity(query, candidate.title);
    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  return best;
}

const BOOKNODE_BASE_URL = "https://booknode.com";
const BOOKNODE_HEADERS = browserHeaders("html");

/**
 * SearchYield: durable candidates first, else GET + parse + promote.
 */
async function loadBooknodeSearchCandidates(
  searchUrl: string,
  signal?: AbortSignal,
): Promise<BooknodeSearchCandidate[]> {
  return booknodeSearchEvidence.readOrSearch(
    searchUrl,
    booknodeLog,
    async () => {
      const searchHtml = await fetchBooknodePage(searchUrl, signal);
      if (!searchHtml) return [];

      return parseBooknodeSearchCandidates(searchHtml);
    },
  );
}

function cleanMarkdownText(value?: string | null): string | undefined {
  const text = decodeHtmlEntities(String(value || ""))
    .replace(/!\[[^\]]*\]\([^)]+\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*_`]+/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
  return text || undefined;
}

function isBooknodeUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return /(^|\.)booknode\.com$/i.test(url.hostname);
  } catch {
    return false;
  }
}

function isBooknodeBookUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      /(^|\.)booknode\.com$/i.test(url.hostname) &&
      !/^\/(?:aide|auteur|serie|theme|profil|search|qsearch|modules|forum)\b/i.test(
        url.pathname,
      ) &&
      /_\d+/.test(url.pathname)
    );
  } catch {
    return false;
  }
}

function isCloudflareBlock(html: string): boolean {
  return (
    /Attention Required!\s*\|\s*Cloudflare/i.test(html) ||
    /Sorry,\s+you have been blocked/i.test(html) ||
    /cdn-cgi\/challenge-platform/i.test(html)
  );
}

function normalizeIssueNumber(value: string): string {
  return String(Number.parseInt(value, 10));
}

function buildSearchQueries(query: string): string[] {
  const trimmed = query.replace(/\s+/g, " ").trim();
  const queries = [trimmed];
  const issue = trimmed.match(/\bn[°º]?\s*0*(\d+)\b/i);
  if (issue?.[1]) {
    const number = normalizeIssueNumber(issue[1]);
    queries.push(
      trimmed.replace(/\bn[°º]?\s*0*\d+\b/i, `n°${number}`),
      trimmed.replace(/\bn[°º]?\s*0*\d+\b/i, `n ${number}`),
      trimmed.replace(/\bn[°º]?\s*0*\d+\b/i, `n${number}`),
    );
  }
  return Array.from(new Set(queries.filter(Boolean)));
}

function stripBooknodeTitleSuffix(value: string): string {
  return value
    .replace(/\s+-\s+Bande Dessinée de .+$/i, "")
    .replace(/\s+-\s+Livre de .+$/i, "")
    .trim();
}

function hasUnrequestedVariant(query: string, title: string): boolean {
  const normalizedQuery = foldDiacritics(query).toLowerCase();
  const normalizedTitle = foldDiacritics(title).toLowerCase();
  const variantTerms = [/\bcollect'?or\b/, /\bhors\s*serie\b/];
  return variantTerms.some(
    (term) => term.test(normalizedTitle) && !term.test(normalizedQuery),
  );
}

function isCandidateAligned(query: string, title: string): boolean {
  if (hasUnrequestedVariantMarker(query, title)) return false;
  if (hasUnrequestedVariant(query, title)) return false;
  const queryIssue = volumeNumberFromTitle(query);
  const titleIssue = volumeNumberFromTitle(title);
  if (queryIssue && titleIssue && queryIssue !== titleIssue) return false;
  return isMetadataTitleAligned({ title }, [query], METADATA_TITLE_ALIGN_FLOOR);
}

function parseFrenchInteger(value?: string | null): number | undefined {
  const parsed = Number(String(value || "").replace(/[^\d]/g, ""));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function booknodePriceConditionFromState(
  state?: string | null,
): BooknodePriceCondition {
  if (state === "1") return "new";
  if (state === "0") return "used";
  return "unknown";
}

export function parseBooknodePriceOffers(
  content: string,
): BooknodePriceOffer[] {
  const offers: BooknodePriceOffer[] = [];
  const seen = new Set<string>();

  const push = (offer: BooknodePriceOffer) => {
    const key = `${offer.condition}:${offer.retailer}:${offer.priceCents}`;
    if (seen.has(key)) return;
    seen.add(key);
    offers.push(offer);
  };

  for (const match of content.matchAll(
    /\[([0-9]+(?:[.,][0-9]{1,2})?)\s*€\s*([^\]]+)\]\((https:\/\/booknode\.com\/modules\/buylink_redirect\.php[^)\s"]+)/gi,
  )) {
    const retailer = cleanMarkdownText(match[2]);
    if (!retailer || /voir les prix/i.test(retailer)) continue;
    const priceCents = parseEuroPriceCents(`${match[1]}€`);
    const url = match[3];
    const state = url.match(/[?&]state=(-?\d+)/)?.[1];
    if (!priceCents) continue;
    push({
      retailer,
      priceCents,
      condition: booknodePriceConditionFromState(state),
      url,
    });
  }

  // Fiche HTML : liens relatifs, `&amp;` décodé par Cheerio ;
  // « 7.48 € » dans `.price`, la boutique dans `.brand`.
  const $ = load(content);
  for (const link of $('a[href*="buylink_redirect.php"]').toArray()) {
    const url = absoluteUrlFromBase(BOOKNODE_BASE_URL, $(link).attr("href"));
    if (!url?.startsWith(`${BOOKNODE_BASE_URL}/modules/buylink_redirect.php`)) {
      continue;
    }
    const label = elementLine($(link)) ?? "";
    if (!label || /voir les prix/i.test(label)) continue;
    const priceText =
      elementLine($(link).find(".price").first()) ??
      label.match(/^([0-9]+(?:[.,][0-9]{1,2})?)\s*€/)?.[0];
    const priceCents = parseEuroPriceCents(priceText);
    if (!priceCents) continue;
    const retailer =
      elementLine($(link).find(".brand").first()) ||
      label.match(/^[0-9]+(?:[.,][0-9]{1,2})?\s*€\s*(.+)$/)?.[1]?.trim() ||
      "Boutique";
    const state = new URL(url).searchParams.get("state");
    push({
      retailer,
      priceCents,
      condition: booknodePriceConditionFromState(state),
      url,
    });
  }

  return offers.sort((a, b) => a.priceCents - b.priceCents);
}

function markdownRatingCount(html: string): number | undefined {
  return parseFrenchInteger(
    html.match(/\b(\d[\d\s]*)\s+notes?\s*\|/i)?.[1] ||
      html.match(/\b(\d[\d\s]*)\s+notes?\b/i)?.[1],
  );
}

function markdownReviewCount(html: string): number | undefined {
  return parseFrenchInteger(
    html.match(/\|\s*\[?(\d[\d\s]*)\s+commentaires?/i)?.[1] ||
      html.match(/\bnotes?[\s\S]{0,120}?(\d[\d\s]*)\s+commentaires?/i)?.[1],
  );
}

function idFromBooknodeUrl(value?: string | null): string | undefined {
  const match = String(value || "").match(/(?:_|media\/)(\d+)(?:[/?#]|$)/);
  return match?.[1];
}

function markdownSectionRaw(html: string, heading: string): string | undefined {
  const escaped = escapeRegExp(heading);
  const match = html.match(
    new RegExp(
      `^#{2,6}\\s+${escaped}\\s*$([\\s\\S]*?)(?=^#{2,6}\\s+|(?![\\s\\S]))`,
      "im",
    ),
  );
  return match?.[1];
}

function markdownCoverUrl(html: string): string | undefined {
  const coverImage =
    html.match(
      /!\[[^\]]*Couverture du livre[^\]]*\]\((https?:\/\/[^)\s]+)\)/i,
    )?.[1] ||
    html.match(
      /!\[[^\]]*\]\((https:\/\/cdn1\.booknode\.com\/book_cover\/[^)\s]+)\)/i,
    )?.[1];
  return coverImage?.split("?")[0];
}

function markdownAuthors(html: string): string[] | undefined {
  const authorSection = markdownSectionRaw(html, "Auteur");
  const source = authorSection || html;
  const authors = Array.from(
    source.matchAll(/\[([^\]]+)\]\(https:\/\/booknode\.com\/auteur\/[^)]+\)/gi),
  )
    .map((match) => cleanMarkdownText(match[1]))
    .filter((value): value is string => Boolean(value));
  return authors.length ? Array.from(new Set(authors)).slice(0, 5) : undefined;
}

function markdownPublisher(html: string): string | undefined {
  const publisherSection =
    markdownSectionRaw(html, "Éditeur") || markdownSectionRaw(html, "Editeur");
  const source = publisherSection || html;
  const match = source.match(
    /\[([^\]]+)\]\(https:\/\/booknode\.com\/editeur\/[^)]+\)/i,
  );
  return cleanMarkdownText(match?.[1]);
}

const BOOKNODE_COVER_URL_RE =
  /https:\/\/cdn1\.booknode\.com\/book_cover\/[^\s"'<>)\]]+/gi;

function isBooknodeCoverAssetUrl(url: string): boolean {
  return (
    url.includes("cdn1.booknode.com/book_cover/") &&
    !url.includes("/version/") &&
    !url.includes("/global/img/")
  );
}

export function parseBooknodeCoverUrls(raw: string): string[] {
  // La page rendue porte aussi ses jaquettes dans du JSON encodé en attribut
  // (`&quot;…jpg&quot;`) : décodé d'abord, l'entité ne colle plus à l'URL.
  const content = decodeHtmlEntities(raw);
  const urls: string[] = [];
  const seenUrls = new Set<string>();
  const seenMediaKeys = new Set<string>();

  const pushRaw = (raw?: string | null) => {
    const trimmed = raw?.split("?")[0]?.trim();
    if (!trimmed || !isBooknodeCoverAssetUrl(trimmed)) return;

    const normalized = normalizeBooknodeCoverUrl(trimmed);
    if (!normalized || seenUrls.has(normalized)) return;

    const mediaKey = booknodeCoverMediaKey(normalized);
    if (mediaKey) {
      if (seenMediaKeys.has(mediaKey)) return;
      seenMediaKeys.add(mediaKey);
    }

    seenUrls.add(normalized);
    urls.push(normalized);
  };

  for (const match of content.matchAll(
    /!\[[^\]]*\]\((https:\/\/cdn1\.booknode\.com\/book_cover\/[^)\s]+)\)/gi,
  )) {
    pushRaw(match[1]);
  }

  for (const match of content.matchAll(BOOKNODE_COVER_URL_RE)) {
    pushRaw(match[0]);
  }

  for (const match of content.matchAll(
    /(?:src|href)=["'](https:\/\/cdn1\.booknode\.com\/book_cover\/[^"']+)["']/gi,
  )) {
    pushRaw(match[1]);
  }

  return urls;
}

function markdownGenres(html: string): string[] | undefined {
  const section =
    markdownSectionRaw(html, "Thèmes") || markdownSectionRaw(html, "Themes");
  if (!section) return undefined;
  const genres = Array.from(
    section.matchAll(/\[([^\]]+)\]\(https:\/\/booknode\.com\/theme\/[^)]+\)/gi),
  )
    .map((match) => cleanMarkdownText(match[1]))
    .filter((value): value is string => Boolean(value));
  return genres.length ? Array.from(new Set(genres)) : undefined;
}

function markdownDescription(html: string): string | undefined {
  const match = html.match(
    /\bR[ée]sum[ée]\s*\n\n([\s\S]*?)(?=\n\n\[Afficher en entier\]|\n\nRecommander ce livre|\n\n#{2,6}\s+|\n\n\* \* \*)/i,
  );
  return cleanMarkdownText(match?.[1]);
}

function markdownSeries(
  html: string,
): Pick<BooknodeBook, "seriesName" | "seriesUrl"> {
  const section =
    markdownSectionRaw(html, "Série") || markdownSectionRaw(html, "Serie");
  const match = section?.match(
    /\[([^\]]+)\]\((https:\/\/booknode\.com\/serie\/[^)\s"]+)/i,
  );
  const seriesName = cleanMarkdownText(
    match?.[1]?.replace(/\s*\([^)]*\)\s*$/, ""),
  );
  return {
    seriesName,
    seriesUrl: absoluteUrlFromBase(BOOKNODE_BASE_URL, match?.[2]),
  };
}

export function parseBooknodeBookPage(
  html: string,
  sourceUrl: string,
): BooknodeBook | null {
  const schemas = parseJsonLdBlocks(html);
  const book = schemas.find((schema) =>
    schemaTypes(schema?.["@type"]).some(
      (type) => type.toLowerCase() === "book",
    ),
  );

  const title =
    firstSchemaValue(book?.name) ||
    metaContent(html, "twitter:title") ||
    metaContent(html, "og:title") ||
    elementLine(load(html)("h1").first()) ||
    html.match(/^#\s+(.+)$/m)?.[1];
  const cleanTitle = cleanText(stripBooknodeTitleSuffix(title || ""));
  if (!cleanTitle) return null;

  const rating = book?.aggregateRating as
    | { ratingValue?: unknown; ratingCount?: unknown; reviewCount?: unknown }
    | undefined;
  const series = book?.isPartOf as
    { name?: unknown; url?: unknown; position?: unknown } | undefined;
  const image =
    firstSchemaValue(book?.image) ||
    metaContent(html, "twitter:image") ||
    metaContent(html, "og:image") ||
    load(html)('img[alt^="Couverture du livre"][src]').first().attr("src") ||
    markdownCoverUrl(html);
  const markdownSeriesData = markdownSeries(html);
  const schemaPublisher = firstSchemaValue(
    (book?.publisher as { name?: unknown } | undefined)?.name ??
      book?.publisher,
  );
  const barcode =
    normalizeProductBarcode(firstSchemaValue(book?.isbn)) ||
    normalizeProductBarcode(firstSchemaValue(book?.gtin13)) ||
    normalizeProductBarcode(firstSchemaValue(book?.gtin)) ||
    undefined;
  const releaseDate =
    firstSchemaValue(book?.datePublished) ||
    firstSchemaValue(book?.dateCreated);
  const pageCount = parseNumber(book?.numberOfPages);

  return {
    id:
      idFromBooknodeUrl(sourceUrl) ||
      idFromBooknodeUrl(firstSchemaValue(book?.["@id"])),
    title: cleanTitle,
    sourceUrl,
    imageUrl: normalizeBooknodeCoverUrl(
      absoluteUrlFromBase(BOOKNODE_BASE_URL, image),
    ),
    description:
      firstSchemaValue(book?.description) || markdownDescription(html),
    authors: schemaNames(book?.author).length
      ? schemaNames(book?.author)
      : markdownAuthors(html),
    publisher: schemaPublisher || markdownPublisher(html),
    genres: schemaNames(book?.genre).length
      ? schemaNames(book?.genre)
      : markdownGenres(html),
    barcode,
    releaseDate,
    pageCount,
    ratingValue: parseNumber(rating?.ratingValue),
    ratingCount: parseNumber(rating?.ratingCount) || markdownRatingCount(html),
    reviewCount: parseNumber(rating?.reviewCount) || markdownReviewCount(html),
    seriesName: firstSchemaValue(series?.name) || markdownSeriesData.seriesName,
    seriesUrl:
      absoluteUrlFromBase(BOOKNODE_BASE_URL, firstSchemaValue(series?.url)) ||
      markdownSeriesData.seriesUrl,
    seriesPosition:
      parseNumber(series?.position) ||
      parseNumber(volumeNumberFromTitle(cleanTitle)),
    priceOffers: (() => {
      const offers = parseBooknodePriceOffers(html);
      return offers.length > 0 ? offers : undefined;
    })(),
  };
}

function quicksearchBooks(
  content: string,
): Array<{ name?: string; href?: string }> {
  const raw = content.trim().startsWith("<")
    ? load(content)("pre, body").first().text()
    : content;
  if (!raw.trim().startsWith("{")) return [];
  try {
    const parsed = JSON.parse(raw) as { book?: unknown };
    if (!Array.isArray(parsed.book)) return [];
    return parsed.book.filter(
      (row): row is { name?: string; href?: string } =>
        Boolean(row) && typeof row === "object",
    );
  } catch {
    return [];
  }
}

export function parseBooknodeSearchCandidates(
  html: string,
): BooknodeSearchCandidate[] {
  const candidates: BooknodeSearchCandidate[] = [];
  const seen = new Set<string>();

  const push = (title?: string, rawUrl?: string) => {
    const cleanTitle = cleanText(title);
    const url = absoluteUrlFromBase(BOOKNODE_BASE_URL, rawUrl);
    if (
      !cleanTitle ||
      /^!?\[?\s*image\b/i.test(cleanTitle) ||
      !url ||
      !isBooknodeBookUrl(url) ||
      seen.has(url)
    ) {
      return;
    }
    seen.add(url);
    candidates.push({ title: cleanTitle, url });
  };

  for (const match of html.matchAll(
    /\[([^\]]+)\]\((https:\/\/booknode\.com\/[^)\s"]+)\)/gi,
  )) {
    push(match[1], match[2]);
  }

  // Recherche rapide (`/qsearch/ajax_quicksearch.php`) : JSON, un `book[]`
  // avec `name` et `href`, servi tel quel ou dans le `<pre>` du solveur.
  for (const book of quicksearchBooks(html)) push(book.name, book.href);

  const $ = load(html);
  for (const link of $("a[href]").toArray()) {
    push(elementLine($(link)), $(link).attr("href"));
  }

  return candidates;
}

/**
 * Page Booknode : direct, puis le solveur anti-bot partagé (Cloudflare bloque
 * le direct). Le lecteur tiers r.jina.ai a été retiré le 2026-12-05 : il ne
 * rendait plus que la page de blocage, acceptée comme une page, ce qui
 * empêchait le repli Byparr.
 */
async function fetchBooknodePage(
  url: string,
  signal?: AbortSignal,
): Promise<string | null> {
  const html = await fetchHtmlPage(url, {
    headers: BOOKNODE_HEADERS,
    timeoutMs: 6000,
    flare: true,
    signal,
  });
  return html && !isCloudflareBlock(html) ? html : null;
}

async function enrichBooknodeWithCovers(
  book: BooknodeBook,
  signal?: AbortSignal,
): Promise<BooknodeBook> {
  const coversUrl = `${book.sourceUrl.replace(/\/$/, "")}/covers`;
  const coversHtml = await fetchBooknodePage(coversUrl, signal);
  if (!coversHtml) return book;

  const coverImages = parseBooknodeCoverUrls(coversHtml);
  if (coverImages.length === 0) return book;

  return {
    ...book,
    coverImages,
    imageUrl: book.imageUrl || coverImages[0],
  };
}

/**
 * La page `/search?q=` ne porte plus ses résultats (chargés par script depuis
 * le 2026-12) ; la recherche rapide du site les rend en JSON.
 */
function searchUrlFor(query: string): string {
  return `${BOOKNODE_BASE_URL}/qsearch/ajax_quicksearch.php?search=${encodeURIComponent(query)}`;
}

function booknodePageUrlAlternates(url: string): string[] {
  const numberedIssueUrl = url.replace(/_n(\d+)_/i, "_n_$1_");
  return Array.from(new Set([numberedIssueUrl, url]));
}

export async function fetchBooknodeMetadata(
  query: string,
  signal?: AbortSignal,
): Promise<BooknodeBook | null> {
  const trimmedQuery = query.trim();
  if (!trimmedQuery) return null;

  if (isBooknodeUrl(trimmedQuery) && isBooknodeBookUrl(trimmedQuery)) {
    for (const url of booknodePageUrlAlternates(trimmedQuery)) {
      const html = await fetchBooknodePage(url, signal);
      const book = html ? parseBooknodeBookPage(html, url) : null;
      if (book) return enrichBooknodeWithCovers(book, signal);
    }
    return null;
  }

  for (const searchQuery of buildSearchQueries(trimmedQuery)) {
    throwIfAborted(signal);
    const searchUrl = searchUrlFor(searchQuery);
    const candidates = await loadBooknodeSearchCandidates(searchUrl, signal);
    if (candidates.length === 0) continue;

    // Le site a répondu : les autres graphies du numéro (« n 179 »,
    // « n179 ») ramènent la même liste, ou moins (mesuré le 2026-12-05).
    const best = pickBestBooknodeSearchCandidate(candidates, trimmedQuery);
    if (!best) return null;

    for (const url of booknodePageUrlAlternates(best.url)) {
      const html = await fetchBooknodePage(url, signal);
      if (!html) continue;
      const product = parseBooknodeBookPage(html, url);
      if (product && isCandidateAligned(trimmedQuery, product.title)) {
        if (
          product.seriesName &&
          hasUnrequestedVariantMarker(trimmedQuery, product.seriesName)
        ) {
          continue;
        }
        return enrichBooknodeWithCovers(product, signal);
      }
    }
    return null;
  }

  return null;
}

export async function getBooknodeSuggestions(name: string): Promise<string[]> {
  const trimmedQuery = name.trim();
  if (!trimmedQuery) return [];

  const titles: string[] = [];
  const seen = new Set<string>();

  for (const searchQuery of buildSearchQueries(trimmedQuery)) {
    const candidates = await loadBooknodeSearchCandidates(
      searchUrlFor(searchQuery),
    );
    if (candidates.length === 0) continue;

    for (const candidate of candidates.slice(0, 5)) {
      const title = candidate.title.trim();
      if (!title || seen.has(title)) continue;
      seen.add(title);
      titles.push(title);
      if (titles.length >= 5) return titles;
    }
  }

  return titles;
}

export function collectBooknodeMappingSignals(content: string): string[] {
  return collectMarkdownMappingSignals(content);
}

export async function collectBooknodeMappingRawKeys(
  query: string,
): Promise<string[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  let urls: string[] = [];
  if (isBooknodeBookUrl(trimmed)) {
    urls = booknodePageUrlAlternates(trimmed);
  } else {
    const candidates = await loadBooknodeSearchCandidates(
      searchUrlFor(trimmed),
    );
    const candidate = candidates[0]?.url;
    if (candidate) urls = booknodePageUrlAlternates(candidate);
  }

  const signalSets: string[][] = [];
  for (const url of urls.slice(0, 2)) {
    const html = await fetchBooknodePage(url);
    if (html) signalSets.push(collectBooknodeMappingSignals(html));
    const coversHtml = await fetchBooknodePage(
      `${url.replace(/\/$/, "")}/covers`,
    );
    if (coversHtml) signalSets.push(collectBooknodeMappingSignals(coversHtml));
  }

  return mergeMappingSignalSets(...signalSets);
}
