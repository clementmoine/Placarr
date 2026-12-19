import {
  barcodesEquivalent,
  normalizeProductBarcode,
} from "@/core/identify/normalize";
import { collectObjectMappingSignals } from "@/lib/dev/scrapeMappingSignals";
import { throwIfAborted } from "@/lib/http/abort";
import { fetchHtmlPage } from "@/lib/http/htmlPage";
import * as cheerio from "cheerio";
import type { CheerioAPI } from "cheerio";

import {
  absoluteUrlFromBase,
  firstSchemaStringValue,
  metaContent,
  schemaNames,
  schemaOfType,
} from "@/providers/shared/jsonLdHtml";

import { planetebdSearchEvidence } from "./durableEvidence";
import { cleanHtmlLine as cleanText } from "@/lib/text/html";
import { isCandidateAligned } from "@/providers/shared/bdRetailerMatch";
import { browserHeaders } from "@/lib/http/userAgents";
import { createLog } from "@/lib/log";

const planTeBDLog = createLog("Planète BD");

const PLANETEBD_BASE_URL = "https://www.planetebd.com";

export type PlanetebdSearchHit = {
  id: string;
  title: string;
  url: string;
  coverUrl?: string;
  ratingStars?: number;
};

export type PlanetebdAlbum = {
  id: string;
  title: string;
  albumTitle?: string;
  sourceUrl: string;
  description?: string;
  imageUrl?: string;
  authors: string[];
  publisher?: string;
  seriesName?: string;
  seriesUrl?: string;
  barcode?: string;
  releaseDate?: string;
  genres: string[];
  ratingLabel?: string;
  ratingStars?: number;
  /** Nombre d'étoiles du barème affiché (4 sur Planète BD). */
  ratingBest?: number;
};

function cleanSearchTitle(raw: string): string {
  return (
    cleanText(
      raw
        .replace(/\(\d+\)\s*,?\s*(?:bd|manga|comics)\s+chez\s+.+$/i, "")
        .replace(/\s+/g, " "),
    ) || raw.trim()
  );
}

export function planetebdSearchUrl(query: string): string {
  const params = new URLSearchParams({ "mot-clef": query.trim() });
  return `${PLANETEBD_BASE_URL}/recherche.html?${params.toString()}`;
}

/** Étoile pleine, quelle que soit sa couleur (jaune BD, rouge manga…). */
const FILLED_STAR = 'img[src*="ico_star_"]:not([src*="ico_star_g"])';
const LEGACY_FILLED_STAR = 'img[src*="ico_star_y"]';

/**
 * Note en étoiles d'un bloc : le groupe `.stars` de la mise en page actuelle
 * (« Note : 3 sur 4 »), sinon les étoiles jaunes de l'ancienne. La légende
 * `.mark-information` répète des étoiles pour chaque palier : jamais comptée,
 * mais lue pour nommer la note (le site y associe un palier à chaque nombre).
 */
function starRating(
  $: CheerioAPI,
  scope: ReturnType<CheerioAPI>,
): { stars?: number; best?: number; label?: string } {
  const group = scope.find(".stars[aria-label]").first();
  if (group.length) {
    const said = group.attr("aria-label")?.match(/(\d+)\s+sur\s+(\d+)/i);
    const stars = said ? Number(said[1]) : group.find(FILLED_STAR).length;
    const best = said ? Number(said[2]) : undefined;
    const label = group
      .parent()
      .find(".mark-row")
      .toArray()
      .map((row) => $(row))
      .find((row) => row.find(`.mark-stars ${FILLED_STAR}`).length === stars)
      ?.find(".mark-label")
      .text();
    return { stars: stars || undefined, best, label: cleanText(label) };
  }
  const stars = scope
    .find(LEGACY_FILLED_STAR)
    .not(".mark-information *").length;
  return { stars: stars || undefined };
}

export function parsePlanetebdSearchHits(html: string): PlanetebdSearchHit[] {
  const $ = cheerio.load(html);
  const hits: PlanetebdSearchHit[] = [];
  const seen = new Set<string>();

  $("article.article").each((_, element) => {
    const block = $(element);
    const link = block
      .find("a[href][title]")
      .filter((_, a) => /\/\d+\.html(?:#.*)?$/i.test($(a).attr("href") || ""))
      .first();
    const href = link.attr("href")?.replace(/#.*$/, "");
    const id = href?.match(/\/(\d+)\.html$/i)?.[1];
    const titleRaw =
      cleanText(block.find("h2 a").first().text()) || link.attr("title");
    const title = titleRaw ? cleanSearchTitle(titleRaw) : undefined;
    const url = absoluteUrlFromBase(PLANETEBD_BASE_URL, href);
    if (!id || !title || !url || seen.has(id)) return;
    seen.add(id);
    hits.push({
      id,
      title,
      url,
      coverUrl: block
        .find('img[src^="https://static.planetebd.com"]')
        .first()
        .attr("src"),
      ratingStars: starRating($, block).stars,
    });
  });

  return hits;
}

function legacyAuthors($: CheerioAPI): string[] {
  const fromTitle = cleanText($("title").first().text())?.match(
    /\bde\s+(.+)$/i,
  )?.[1];
  return fromTitle
    ? fromTitle.split(",").map((part) => cleanText(part) ?? "")
    : [];
}

export function parsePlanetebdAlbumPage(
  html: string,
  sourceUrl: string,
): PlanetebdAlbum | null {
  const $ = cheerio.load(html);
  const id =
    sourceUrl.match(/\/(\d+)\.html(?:#.*)?$/i)?.[1] ||
    html.match(/album-cover-normal-(\d+)/i)?.[1];
  if (!id) return null;

  const book = schemaOfType($, ["book"]);
  const seriesLink = $('a[href*="/series/"][href$=".html"]').first();
  const seriesName = cleanText(seriesLink.text());
  const seriesUrl = absoluteUrlFromBase(
    PLANETEBD_BASE_URL,
    seriesLink.attr("href"),
  );
  const albumTitle = cleanText($(".album-title").first().text());
  const h1 = cleanText($("h1").first().text());
  const title =
    [h1, albumTitle].filter(Boolean).join(" : ") ||
    metaContent(html, "og:title")
      ?.replace(/\s+chez\s+.+$/i, "")
      .replace(/\s+-\s+PlaneteBD$/i, "")
      .trim() ||
    cleanText(metaContent(html, "itemprop:name"));
  if (!title) return null;

  // Noms affichés par la fiche (pseudonymes : « Fabcaro »), sinon le JSON-LD
  // (état civil), sinon le `<title>` de l'ancienne mise en page.
  const shownAuthors = $(".widget .author h2 a")
    .toArray()
    .map((a) => cleanText($(a).text()) ?? "");
  const authors = Array.from(
    new Set(
      [shownAuthors, schemaNames(book?.author), legacyAuthors($)]
        .find((names) => names.some(Boolean))
        ?.filter(Boolean) ?? [],
    ),
  );

  const publisher =
    firstSchemaStringValue(book?.publisher) ||
    cleanText($('[itemprop="editor"]').first().text());
  const description =
    cleanText($("h3.album-summary").first().text()) ||
    cleanText($('h2[itemprop="description"]').first().text()) ||
    metaContent(html, "og:description");
  const isbnLabel = $(".entitled")
    .filter((_, el) => /^isbn$/i.test($(el).text().trim()))
    .first();
  const barcode = normalizeProductBarcode(
    firstSchemaStringValue(book?.isbn) ||
      metaContent(html, "og:isbn") ||
      isbnLabel.next().text() ||
      $('[itemprop="isbn"]')
        .first()
        .text()
        .match(/\d{13}/)?.[0] ||
      "",
  );
  const releaseDate =
    firstSchemaStringValue(book?.datePublished) ||
    $('[itemprop="datePublished"][content]').first().attr("content");
  const genres = Array.from(
    new Set(
      $('.album-details a[href^="/recherche/genre/"], [itemprop="genre"]')
        .toArray()
        .map((el) => cleanText($(el).text()))
        .filter((g): g is string => Boolean(g)),
    ),
  );
  const imageUrl =
    metaContent(html, "og:image") ||
    $('img[src^="https://static.planetebd.com/dynamicImages/album/cover/"]')
      .first()
      .attr("src");
  const rateBlock = $(".rate").first();
  const rating = rateBlock.length
    ? starRating($, rateBlock)
    : starRating($, $("body"));
  const ratingLabel =
    rating.label || cleanText($(".mark-information h2").first().text());

  return {
    id,
    title,
    albumTitle,
    sourceUrl: absoluteUrlFromBase(PLANETEBD_BASE_URL, sourceUrl) || sourceUrl,
    description,
    imageUrl,
    authors,
    publisher,
    seriesName,
    seriesUrl,
    barcode: barcode || undefined,
    releaseDate,
    genres,
    ratingLabel,
    ratingStars: rating.stars,
    ratingBest: rating.best,
  };
}

const HTML_PAGE = {
  headers: browserHeaders("html"),
  timeoutMs: 20_000,
  flare: true,
} as const;

function fetchHtml(url: string, signal?: AbortSignal) {
  return fetchHtmlPage(url, { ...HTML_PAGE, signal });
}

export async function searchPlanetebdHits(
  query: string,
  signal?: AbortSignal,
): Promise<PlanetebdSearchHit[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const searchUrl = planetebdSearchUrl(trimmed);

  return planetebdSearchEvidence.readOrSearch(
    searchUrl,
    planTeBDLog,
    async () => {
      const html = await fetchHtml(searchUrl, signal);
      if (!html) return [];
      return parsePlanetebdSearchHits(html);
    },
  );
}

export async function fetchPlanetebdAlbum(
  url: string,
  signal?: AbortSignal,
): Promise<PlanetebdAlbum | null> {
  const absolute = absoluteUrlFromBase(PLANETEBD_BASE_URL, url);
  if (!absolute) return null;
  const html = await fetchHtml(absolute, signal);
  return html ? parsePlanetebdAlbumPage(html, absolute) : null;
}

export async function resolvePlanetebdMetadata(options: {
  name?: string;
  barcode?: string;
  lookupQueries?: string[];
  signal?: AbortSignal;
}): Promise<PlanetebdAlbum | null> {
  const { signal } = options;
  const queries = Array.from(
    new Set(
      [options.name, ...(options.lookupQueries || [])]
        .map((q) => String(q || "").trim())
        .filter(Boolean),
    ),
  );
  const barcode = normalizeProductBarcode(options.barcode || "");

  if (barcode && queries.length > 0) {
    const hits = await searchPlanetebdHits(barcode, signal);
    for (const hit of hits.slice(0, 4)) {
      throwIfAborted(signal);
      const album = await fetchPlanetebdAlbum(hit.url, signal);
      if (!album?.barcode) continue;
      if (!barcodesEquivalent(album.barcode, barcode)) continue;
      if (queries.some((q) => isCandidateAligned(q, album.title))) return album;
    }
  }

  for (const query of queries) {
    throwIfAborted(signal);
    const hits = await searchPlanetebdHits(query, signal);
    for (const hit of hits.slice(0, 8)) {
      if (!isCandidateAligned(query, hit.title)) continue;
      throwIfAborted(signal);
      const album = await fetchPlanetebdAlbum(hit.url, signal);
      if (!album) continue;
      if (!isCandidateAligned(query, album.title)) continue;
      return album;
    }
  }

  return null;
}

export async function getPlanetebdSuggestions(name: string): Promise<string[]> {
  const hits = await searchPlanetebdHits(name);
  return hits.slice(0, 5).map((hit) => hit.title);
}

export async function collectPlanetebdMappingRawKeys(
  query: string,
): Promise<string[]> {
  const hits = await searchPlanetebdHits(query);
  const album = hits[0] ? await fetchPlanetebdAlbum(hits[0].url) : null;
  return collectObjectMappingSignals({ hits: hits.slice(0, 3), album });
}
