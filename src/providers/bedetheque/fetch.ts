import { load, type CheerioAPI } from "cheerio";

import { fetchGetWithFlareFallback } from "@/lib/http/scrapeFetch";

import {
  bookIdentifierToEan13,
  normalizeProductBarcode,
} from "@/core/identify/normalize";
import {
  normalizeVolumeNumber,
  stripVolumeMarkersFromTitle,
  trailingVolumeNumber,
  volumeNumberFromTitle,
  VOLUME_NUMBER_SUFFIX_PATTERN,
} from "@/core/enrich/titles/volumeNumber";
import {
  hasHorsSerieMarker,
  horsSerieSeriesPart,
} from "@/core/enrich/titles/horsSerie";
import {
  metadataTitleSimilarity,
  hasUnrequestedVariantMarker,
} from "@/core/enrich/titleMatching";
import { collectHtmlMappingSignals } from "@/lib/dev/scrapeMappingSignals";

import { bedethequeSeriesEvidence } from "./durableEvidence";
import { foldDiacritics, foldMarks, textMatchKey } from "@/lib/text/fold";
import { elementLine, metaContent } from "@/providers/shared/jsonLdHtml";
import { cleanHtmlParagraphs as cleanText } from "@/lib/text/html";
import { parseEuroPriceCents } from "@/lib/money/parsePrice";
import { browserHeaders } from "@/lib/http/userAgents";
import { createLog } from "@/lib/log";

const bedethequeLog = createLog("Bedetheque");

export type BedethequeCreditEntry = {
  role: string;
  names: string[];
};

export interface BedethequeAlbum {
  id: string;
  title: string;
  sourceUrl: string;
  imageUrl?: string;
  description?: string;
  /** Extra media from /media/{Couvertures,Versos,Planches,...} on the album page. */
  media?: Array<{ url: string; mediaKind: string }>;
  publisher?: string;
  releaseYear?: number;
  legalDeposit?: string;
  ratingValue?: number;
  ratingCount?: number;
  authors?: string[];
  credits?: BedethequeCreditEntry[];
  pageCount?: number;
  format?: string;
  weight?: string;
  priceEstimate?: string;
  genre?: string;
  seriesName?: string;
  seriesUrl?: string;
  seriesPosition?: number;
  /**
   * Normalized issue label ("36", "100bis"); unlike seriesPosition it keeps
   * French interim suffixes, so n°100bis never passes for n°100.
   */
  issueNumber?: string;
  alternateTitles?: string[];
  barcode?: string;
  /** C2C marketplace listings from the album page (prix-annonce). */
  saleListings?: BedethequeSaleListing[];
  /** Partner retail prices when present in static HTML (BDfugue widget). */
  retailPrices?: BedethequeRetailPrices;
}

export type BedethequeRetailPrices = {
  priceNewCents?: number;
};

export interface BedethequeSaleListing {
  listingId?: string;
  seller?: string;
  condition?: string;
  priceCents: number;
}

export type BedethequeSeriesCandidate = {
  id: number;
  label: string;
};

const BEDETHEQUE_BASE_URL = "https://www.bedetheque.com";
const BEDETHEQUE_HEADERS = browserHeaders("html");

/** Album slugs write suffixed issues as `Tome-100Bis` / `Numero-100-Bis`. */
const ALBUM_URL_ISSUE_PATTERN = `\\d+(?:-?${VOLUME_NUMBER_SUFFIX_PATTERN})?`;
const ALBUM_ISSUE_LINK_RE = new RegExp(
  `BD-[^"'\\s]*-Numero-(${ALBUM_URL_ISSUE_PATTERN})-(\\d+)\\.html`,
  "gi",
);
const ALBUM_TOME_LINK_RE = new RegExp(
  `BD-[^"'\\s]+-Tome-(${ALBUM_URL_ISSUE_PATTERN})-[^"'\\s]+-(\\d+)\\.html`,
  "gi",
);

function hiddenInputValue($: CheerioAPI, id: string): string | undefined {
  return $(`input[id="${id}" i]`).first().attr("value")?.trim() || undefined;
}

export function absoluteBedethequeUrl(
  value?: string | null,
): string | undefined {
  if (!value) return undefined;
  if (/^https?:\/\//i.test(value)) return value;
  if (value.startsWith("/")) return `${BEDETHEQUE_BASE_URL}${value}`;
  return `${BEDETHEQUE_BASE_URL}/${value}`;
}

function asDocument(html: string | CheerioAPI): CheerioAPI {
  return typeof html === "string" ? load(html) : html;
}

/**
 * Fiche de l'album lui-même : une page liste aussi les autres éditions, chacune
 * dans son `dl.bdt-sheet` avec son « Identifiant ».
 */
function albumSheet($: CheerioAPI) {
  const id = hiddenInputValue($, "IdAlbum");
  const sheets = $("dl.bdt-sheet");
  const own = sheets.filter((_, sheet) =>
    $(sheet)
      .children("dt")
      .toArray()
      .some(
        (dt) =>
          elementLine($(dt)) === "Identifiant" &&
          elementLine($(dt).next("dd")) === id,
      ),
  );
  return own.length ? own.first() : sheets.first();
}

/**
 * Champs « libellé → valeur » de la fiche album, libellés en minuscules :
 * `<li><label>Editeur :</label>…</li>` (ancien gabarit) et `<dt>Éditeur</dt>
 * <dd>…</dd>` de la fiche de l'album (gabarit actuel).
 */
export function parseBedethequeAlbumInfoFields(
  html: string | CheerioAPI,
): Record<string, string> {
  const $ = asDocument(html);
  const fields: Record<string, string> = {};
  const add = (rawLabel: string | undefined, value: string | undefined) => {
    const label = rawLabel
      ?.replace(/\s*:\s*$/, "")
      .trim()
      .toLowerCase();
    if (label && value && !(label in fields)) fields[label] = value;
  };

  for (const label of $("li > label").toArray()) {
    const item = $(label).parent();
    const value = cleanText((item.html() ?? "").replace($.html(label), ""));
    add(elementLine($(label)), value);
  }
  for (const dt of albumSheet($).children("dt").toArray()) {
    add(elementLine($(dt)), elementLine($(dt).next("dd")));
  }

  return fields;
}

/** Bédéthèque uses « non coté » when the album has no market estimate. */
export function isKnownBedethequePriceEstimate(
  value?: string | null,
): value is string {
  const trimmed = value?.trim();
  if (!trimmed) return false;

  const normalized = foldMarks(trimmed.toLowerCase());
  return !/^non\s+cotee?$/.test(normalized);
}

const BEDETHEQUE_MEDIA_URL_RE =
  /https?:\/\/(?:www\.)?bedetheque\.com\/media\/([^/"'\s?)]+)\/([^"'\s?)]+)/gi;

/**
 * Auteurs par métier du bloc `liste-auteurs` : « (Scénario) » avant le lien
 * (`span.metier`, ancien gabarit) ou après lui (`small`, gabarit actuel).
 */
export function parseBedethequeCreditedRoles(
  html: string | CheerioAPI,
): BedethequeCreditEntry[] {
  const $ = asDocument(html);
  const block = $(".liste-auteurs").first();
  if (!block.length) return [];

  const byRole = new Map<string, string[]>();

  for (const link of block.find('a[title^="Voir la fiche de "]').toArray()) {
    const roleLabel =
      $(link).prev("span.metier").text() ||
      $(link).nextAll("small").first().text();
    // Texte déjà décodé : « <Collectif> » est un nom, pas une balise.
    const role = roleLabel.match(/\(([^)]+)\)/)?.[1]?.trim();
    const name = $(link)
      .attr("title")
      ?.replace(/^Voir la fiche de\s+/, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!role || !name) continue;
    const names = byRole.get(role) ?? [];
    if (!names.includes(name)) names.push(name);
    byRole.set(role, names);
  }

  return Array.from(byRole.entries()).map(([role, names]) => ({ role, names }));
}

function parseBedethequePageCount(
  $: CheerioAPI,
  infoFields: Record<string, string>,
) {
  const fromSchema = Number.parseInt(
    elementLine($('[itemprop="numberOfPages"]').first()) || "",
    10,
  );
  if (Number.isFinite(fromSchema) && fromSchema > 0) return fromSchema;

  const fromLabel = Number.parseInt(infoFields.planches || "", 10);
  if (Number.isFinite(fromLabel) && fromLabel > 0) return fromLabel;

  return undefined;
}

export function parseBedethequeMediaUrls(
  html: string,
): Array<{ url: string; mediaKind: string }> {
  const seen = new Set<string>();
  const media: Array<{ url: string; mediaKind: string }> = [];

  for (const match of html.matchAll(BEDETHEQUE_MEDIA_URL_RE)) {
    const mediaKind = match[1]?.trim();
    const fileName = match[2]?.trim();
    if (!mediaKind || !fileName) continue;
    const url = absoluteBedethequeUrl(`/media/${mediaKind}/${fileName}`);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    media.push({ url, mediaKind });
  }

  return media;
}

/**
 * Annonces de la fiche : lignes `tr#Vente_N` (ancien gabarit) ou cartes
 * `div.bdt-classified#Vente_N` (gabarit actuel).
 */
export function parseBedethequeSaleListings(
  html: string | CheerioAPI,
): BedethequeSaleListing[] {
  const $ = asDocument(html);
  const listings: BedethequeSaleListing[] = [];

  for (const element of $('[id^="Vente_"]').toArray()) {
    const row = $(element);
    const listingId = row.attr("id")?.match(/^Vente_(\d+)$/)?.[1];
    if (!listingId) continue;
    const seller =
      elementLine(row.find('a[href*="RechVendeur="]').first()) ||
      elementLine(row.find('[class*="vendeur"] u').first());
    const condition =
      elementLine(row.find("td.tdv > b").first()) ||
      elementLine(row.find(".bdt-etat-pastille").first());
    const priceText = elementLine(
      row.find(".prix-annonce, .bdt-classified-price").first(),
    );
    const priceCents = parseEuroPriceCents(priceText);
    if (!priceCents) continue;
    listings.push({ listingId, seller, condition, priceCents });
  }

  return listings.sort((a, b) => a.priceCents - b.priceCents);
}

/** BDfugue partner price when the server renders it into the album HTML. */
export function parseBedethequeRetailPrices(
  html: string | CheerioAPI,
): BedethequeRetailPrices | undefined {
  const $ = asDocument(html);
  const hiddenNew = hiddenInputValue($, "prix_bdfugue");
  const panierNew = elementLine($("span.PrixAlbumPanier").first());

  const priceNewCents =
    parseEuroPriceCents(hiddenNew) ?? parseEuroPriceCents(panierNew);
  if (!priceNewCents) return undefined;

  return { priceNewCents };
}

export function isBedethequeAlbumUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      /(^|\.)bedetheque\.com$/i.test(url.hostname) &&
      /\/BD-[^/]+-\d+\.html$/i.test(url.pathname)
    );
  } catch {
    return false;
  }
}

function seriesQueryFromTitle(title: string): string {
  // A hors-série title names the series before the marker; the subtitle
  // after it never matches the catalog's series autocomplete.
  return stripVolumeMarkersFromTitle(horsSerieSeriesPart(title) ?? title);
}

function parentheticalFragments(value?: string | null): string[] {
  if (!value?.trim()) return [];
  return Array.from(value.matchAll(/\(([^)]+)\)/g))
    .map((match) => cleanText(match[1]))
    .filter((fragment): fragment is string => Boolean(fragment));
}

function parseBedethequeAlternateTitles(
  $: CheerioAPI,
  infoFields: Record<string, string>,
  seriesName?: string,
): string[] {
  const alternates = new Set<string>();

  for (const fragment of parentheticalFragments(seriesName)) {
    alternates.add(fragment);
  }

  const labelledOriginal = infoFields["titre original"];
  if (labelledOriginal) alternates.add(labelledOriginal);

  const hiddenOriginal = hiddenInputValue($, "TitreOriginal");
  if (hiddenOriginal) alternates.add(hiddenOriginal);

  return Array.from(alternates);
}

const H2_LEADING_ISSUE_RE = new RegExp(
  `^(\\d+(?:\\s?${VOLUME_NUMBER_SUFFIX_PATTERN})?)\\s*\\.`,
  "i",
);
const H2_NUMERO_ISSUE_RE = new RegExp(
  `Num[ée]ro\\s+(\\d+(?:\\s?${VOLUME_NUMBER_SUFFIX_PATTERN})?)`,
  "i",
);
const URL_TOME_NUMERO_ISSUE_RE = new RegExp(
  `-Tome-(${ALBUM_URL_ISSUE_PATTERN})-Numero-`,
  "i",
);
const URL_TOME_ISSUE_RE = new RegExp(
  `-Tome-(${ALBUM_URL_ISSUE_PATTERN})-`,
  "i",
);

/** Legacy pages used the first unadorned h2. Current pages have a login heading. */
function albumHeading($: CheerioAPI) {
  const heading = $("h2.bdt-ah-sub").first();
  if (heading.length) return heading;
  // Gabarit actuel (fiches `dl.bdt-sheet`) : un one-shot n'a pas de sous-titre,
  // et ses h2 nus sont ceux des fenêtres (« Connexion », « Poster un avis »).
  if ($("dl.bdt-sheet").length > 0) return heading;
  return $("h2:not([class], [id])").first();
}

/** A position such as HS-SPM1 supersedes any "Tome N" in the subtitle. */
function specialIssueLabelFromHeading(
  $: CheerioAPI,
  heading: ReturnType<typeof albumHeading>,
): string | null {
  let prefix = "";
  for (const node of heading.contents()) {
    if (node.type === "text") {
      prefix += node.data;
      continue;
    }
    const label = $(node);
    if (!label.is("span.numa, span.bdt-numa")) return null;
    const composite = `${prefix}${label.text()}`.replace(/\s+/g, "");
    return composite && normalizeVolumeNumber(composite) === "NaN"
      ? composite
      : null;
  }
  return null;
}

function issueNumberFromBedethequeHeading(
  h2Plain: string,
  ogTitle: string | undefined,
  url: string,
): string | null {
  const h2Leading = h2Plain?.match(H2_LEADING_ISSUE_RE)?.[1];
  if (h2Leading) return normalizeVolumeNumber(h2Leading);

  const fromTitle =
    volumeNumberFromTitle(h2Plain) || volumeNumberFromTitle(ogTitle || "");
  if (fromTitle) return fromTitle;

  const numeroInH2 = h2Plain.match(H2_NUMERO_ISSUE_RE)?.[1];
  if (numeroInH2) return normalizeVolumeNumber(numeroInH2);

  const fromUrl =
    url.match(URL_TOME_NUMERO_ISSUE_RE)?.[1] ||
    url.match(URL_TOME_ISSUE_RE)?.[1];
  if (fromUrl) return normalizeVolumeNumber(fromUrl);

  return null;
}

/**
 * Recherches de série pour un titre : la série devant un numéro nu final
 * (« Naruto 37 »), la série sans marqueur de tome, puis le titre tel quel. L'
 * autocomplete ignore casse et accents : une variante qui ne diffère que par
 * eux coûterait une page de plus pour la même réponse.
 */
function buildSeriesSearchQueries(query: string): string[] {
  const trimmed = query.replace(/\s+/g, " ").trim();
  const trailing = trailingVolumeNumber(trimmed);
  const seen = new Set<string>();
  return [
    trailing ? seriesQueryFromTitle(trailing.series) : "",
    seriesQueryFromTitle(trimmed),
    trimmed,
  ].filter((candidate) => {
    const key = textMatchKey(candidate);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function parseBedethequeSeriesAlbumLinks(html: string): Array<{
  issue: string;
  albumId: string;
  albumPath: string;
}> {
  const seen = new Set<string>();
  const links: Array<{ issue: string; albumId: string; albumPath: string }> =
    [];

  const pushMatch = (albumPath: string, issue: string, albumId: string) => {
    const key = `${issue}:${albumId}`;
    if (seen.has(key)) return;
    seen.add(key);
    links.push({ issue, albumId, albumPath });
  };

  for (const match of html.matchAll(ALBUM_ISSUE_LINK_RE)) {
    pushMatch(match[0], normalizeVolumeNumber(match[1]), match[2]);
  }

  for (const match of html.matchAll(ALBUM_TOME_LINK_RE)) {
    pushMatch(match[0], normalizeVolumeNumber(match[1]), match[2]);
  }

  return links;
}

/** Listing anchors carry the full album title: `title="Voir la fiche Album de {Série} -{label}- {Sous-titre}"`. */
const ALBUM_TITLE_PREFIX = /^Voir la fiche album de\s+/i;
const ALBUM_PATH_RE = /BD-[^"']*-(\d+)\.html$/;

export type BedethequeSeriesAlbumEntry = {
  albumPath: string;
  albumId: string;
  /** Position label between dashes ("7", "100Bis", "HS-SPM1"). */
  label?: string;
  title: string;
};

export function parseBedethequeSeriesAlbumEntries(
  html: string,
): BedethequeSeriesAlbumEntry[] {
  const $ = load(html);
  const seen = new Set<string>();
  const entries: BedethequeSeriesAlbumEntry[] = [];

  for (const link of $("a[href][title]").toArray()) {
    const rawTitle = $(link).attr("title") ?? "";
    if (!ALBUM_TITLE_PREFIX.test(rawTitle)) continue;
    const albumPath = $(link).attr("href")?.trim() ?? "";
    const albumId = albumPath.match(ALBUM_PATH_RE)?.[1];
    // Attribut déjà décodé : seuls les espaces sont à regrouper.
    const title = rawTitle
      .replace(ALBUM_TITLE_PREFIX, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!albumId || !title || seen.has(albumId)) continue;
    seen.add(albumId);
    const label = title.match(/\s-(\S+)-\s/)?.[1];
    entries.push({ albumPath, albumId, label, title });
  }

  return entries;
}

// Bédéthèque codes HS as "HS-SPM1", "HS2017", "HS2022/11", … — all start
// with "HS"; regular tomes are bare numbers ("1", "178").
const HORS_SERIE_LABEL_RE = /^hs/i;
const ALBUM_TITLE_MIN_SIMILARITY = 0.5;

/**
 * Hors-série issues live outside the numbered sequence, so the requested
 * "Tome N" (part of the special issue's own subtitle) must never be matched
 * against series positions — the album is chosen by title similarity among
 * HS-labelled entries instead.
 */
export function pickBedethequeHorsSerieAlbumPath(
  entries: BedethequeSeriesAlbumEntry[],
  query: string,
): string | null {
  let best: BedethequeSeriesAlbumEntry | null = null;
  let bestScore = 0;

  for (const entry of entries) {
    if (!entry.label || !HORS_SERIE_LABEL_RE.test(entry.label)) continue;
    const score = metadataTitleSimilarity(query, entry.title);
    if (score > bestScore) {
      best = entry;
      bestScore = score;
    }
  }

  return bestScore >= ALBUM_TITLE_MIN_SIMILARITY
    ? (best?.albumPath ?? null)
    : null;
}

function bedethequeAlbumsPageUrl(series: BedethequeSeriesCandidate): string {
  const slug = foldDiacritics(series.label)
    .replace(/['’]/g, "-")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${BEDETHEQUE_BASE_URL}/albums-${series.id}-BD-${slug}.html`;
}

/**
 * Code-barres de l'album : celui de sa fiche (« EAN/ISBN », ISBN-10 converti),
 * vide si la fiche n'en donne pas. Le champ caché `EAN` sert au widget d'achat
 * et porte souvent l'EAN d'une autre édition (réédition d'une EO sans ISBN) :
 * il n'est lu que sur une page sans fiche d'album (ancien gabarit).
 */
function albumBarcode(
  $: CheerioAPI,
  infoFields: Record<string, string>,
): string | undefined {
  if ($("dl.bdt-sheet").length > 0) {
    return bookIdentifierToEan13(infoFields["ean/isbn"]) ?? undefined;
  }
  return hiddenInputValue($, "EAN") || hiddenInputValue($, "EANs");
}

export function parseBedethequeAlbumPage(
  html: string,
  sourceUrl: string,
): BedethequeAlbum | null {
  const $ = load(html);
  const id =
    hiddenInputValue($, "IdAlbum") || sourceUrl.match(/-(\d+)\.html$/i)?.[1];
  if (!id) return null;

  const ogTitle = metaContent(html, "og:title");
  const seriesLink = $("h1 > a[href][title]").first();
  const seriesName = seriesLink.attr("title")?.trim();
  const seriesUrl = absoluteBedethequeUrl(seriesLink.attr("href"));
  const heading = albumHeading($);
  const issueTitle = cleanText(heading.html());
  const specialIssueLabel = specialIssueLabelFromHeading($, heading);
  const seriesPositionRaw = specialIssueLabel
    ? null
    : issueNumberFromBedethequeHeading(
        issueTitle || "",
        ogTitle,
        sourceUrl || metaContent(html, "og:url") || "",
      );
  const specialIssueSubtitle =
    specialIssueLabel && issueTitle
      ? issueTitle
          .replace(specialIssueLabel, "")
          .replace(/^\s*\.\s*/, "")
          .trim()
      : undefined;

  const title =
    seriesName && seriesPositionRaw
      ? `${seriesName} n°${seriesPositionRaw}`
      : seriesName && specialIssueSubtitle
        ? `${seriesName} - ${specialIssueSubtitle}`
        : seriesName && issueTitle
          ? `${seriesName} ${issueTitle}`
          : ogTitle || issueTitle;
  if (!title) return null;

  const infoFields = parseBedethequeAlbumInfoFields($);
  const publisher =
    elementLine($("span.editeur, [itemprop='publisher']").first()) ||
    infoFields["éditeur"] ||
    infoFields.editeur;
  const datePublished = $('meta[itemprop="datePublished"]')
    .first()
    .attr("content");
  // « 10/2025 · parution 23/10/2025 » : le mois et l'année du dépôt.
  const legalDeposit = [
    infoFields["dépôt légal"],
    infoFields["dépot légal"],
    infoFields["depot legal"],
    elementLine($('[title="Dépôt légal"], [title="Dépot légal"]').first()),
  ]
    .map((value) => value?.match(/\d{2}\/\d{4}/)?.[0])
    .find(Boolean);
  const releaseYear = Number.parseInt(
    elementLine($("span.annee").first())?.match(/^\d{4}$/)?.[0] ||
      datePublished?.match(/^(\d{4})-/)?.[1] ||
      legalDeposit?.slice(3) ||
      "",
    10,
  );
  const ratingValue = Number.parseFloat(
    elementLine($('[itemprop="ratingValue"]').first()) || "",
  );
  const ratingCount = Number.parseInt(
    elementLine($('[itemprop="ratingCount"]').first()) || "",
    10,
  );

  const credits = parseBedethequeCreditedRoles($);
  const authors = credits.length
    ? Array.from(new Set(credits.flatMap((entry) => entry.names)))
    : [];

  const pageCount = parseBedethequePageCount($, infoFields);
  const description = cleanText(
    $('[itemprop="description"]').first().html() ?? undefined,
  );
  const genreNode = $('[itemprop="genre"]').first();
  const genre = cleanText(genreNode.attr("content") || genreNode.html());

  const imageUrl = absoluteBedethequeUrl(
    hiddenInputValue($, "Couverture") ||
      metaContent(html, "og:image") ||
      metaContent(html, "twitter:image"),
  );

  const barcode = albumBarcode($, infoFields);

  const media = parseBedethequeMediaUrls(html);
  const saleListings = parseBedethequeSaleListings($);
  const retailPrices = parseBedethequeRetailPrices($);

  return {
    id,
    title,
    sourceUrl,
    imageUrl,
    description,
    media: media.length > 0 ? media : undefined,
    saleListings: saleListings.length > 0 ? saleListings : undefined,
    retailPrices,
    publisher,
    releaseYear: Number.isFinite(releaseYear) ? releaseYear : undefined,
    legalDeposit,
    ratingValue: Number.isFinite(ratingValue) ? ratingValue : undefined,
    ratingCount: Number.isFinite(ratingCount) ? ratingCount : undefined,
    authors: authors.length ? authors : undefined,
    credits: credits.length ? credits : undefined,
    pageCount,
    format: infoFields.format,
    weight: infoFields.poids,
    priceEstimate: isKnownBedethequePriceEstimate(infoFields.estimation)
      ? infoFields.estimation
      : undefined,
    genre,
    seriesName,
    seriesUrl,
    seriesPosition: seriesPositionRaw
      ? Number.parseInt(seriesPositionRaw, 10)
      : undefined,
    issueNumber:
      seriesPositionRaw ?? specialIssueLabel?.toLowerCase() ?? undefined,
    alternateTitles: parseBedethequeAlternateTitles($, infoFields, seriesName),
    barcode: barcode || undefined,
  };
}

const SERIES_CANDIDATE_MIN_SIMILARITY = 0.55;

function withoutParentheticalQualifier(label: string): string {
  return label
    .replace(/\([^)]*\)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Series candidates ordered by similarity to the requested title. Variant
 * series ("Super Picsou Géant (Supplément Picsou Magazine)") score on their
 * qualifier-free base name too, so they stay reachable as fallbacks when the
 * requested issue only exists in the variant series — album-level issue and
 * title guards still decide the final match.
 */
export function rankBedethequeSeriesCandidates(
  query: string,
  candidates: BedethequeSeriesCandidate[],
): BedethequeSeriesCandidate[] {
  if (!candidates.length) return [];

  const eligible = candidates.filter(
    (candidate) => !hasUnrequestedVariantMarker(query, candidate.label),
  );
  const pool = eligible.length > 0 ? eligible : candidates;
  if (pool.length === 1) return pool;

  const target = seriesQueryFromTitle(query);
  return pool
    .map((candidate) => {
      const direct = metadataTitleSimilarity(target, candidate.label);
      const base = withoutParentheticalQualifier(candidate.label);
      const score = Math.max(
        direct,
        base && base !== candidate.label
          ? metadataTitleSimilarity(target, base)
          : 0,
      );
      return { candidate, score, direct };
    })
    .filter((entry) => entry.score >= SERIES_CANDIDATE_MIN_SIMILARITY)
    .sort((a, b) => b.score - a.score || b.direct - a.direct)
    .map((entry) => entry.candidate);
}

export function pickBedethequeSeriesCandidate(
  query: string,
  candidates: BedethequeSeriesCandidate[],
): BedethequeSeriesCandidate | null {
  return rankBedethequeSeriesCandidates(query, candidates)[0] ?? null;
}

export function isBedethequeBarcodeQuery(value: string): boolean {
  return Boolean(normalizeProductBarcode(value));
}

export function bedethequeAlbumMatchesBarcode(
  album: Pick<BedethequeAlbum, "barcode">,
  barcode?: string | null,
): boolean {
  const expected = normalizeProductBarcode(barcode);
  if (!expected) return true;
  const found = normalizeProductBarcode(album.barcode);
  if (!found) return true;
  return found === expected;
}

export function pickBedethequeAlbumLink(
  links: Array<{ issue: string; albumId: string; albumPath: string }>,
  issueNumber: string | null,
): string | null {
  if (!links.length) return null;
  if (issueNumber) {
    const match = links.find((link) => link.issue === issueNumber);
    if (match) return match.albumPath;
    return null;
  }
  return links[0]?.albumPath ?? null;
}

async function fetchBedethequeHtml(url: string): Promise<string | null> {
  try {
    const response = await fetchGetWithFlareFallback(url, {
      headers: BEDETHEQUE_HEADERS,
      responseType: "text",
      transformResponse: [(data) => data],
      timeout: 12_000,
      validateStatus: () => true,
    });
    const html = String(response.data || "");
    if (response.status >= 400 || !html.trim()) return null;
    return html;
  } catch {
    return null;
  }
}

export async function searchBedethequeSeries(
  query: string,
): Promise<BedethequeSeriesCandidate[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const searchUrl = new URL(`${BEDETHEQUE_BASE_URL}/ajax/tout`);
  searchUrl.searchParams.set("term", trimmed);
  const requestUrl = searchUrl.toString();

  return bedethequeSeriesEvidence.readOrSearch(
    requestUrl,
    bedethequeLog,
    async () => {
      try {
        const response = await fetchGetWithFlareFallback(requestUrl, {
          headers: BEDETHEQUE_HEADERS,
          timeout: 10_000,
          validateStatus: () => true,
        });
        if (response.status >= 400 || !Array.isArray(response.data)) return [];

        return response.data.flatMap(
          (entry: { id?: string; label?: string }) => {
            const id = entry.id?.match(/^S(\d+)$/)?.[1];
            const label = cleanText(entry.label);
            if (!id || !label) return [];
            return [{ id: Number.parseInt(id, 10), label }];
          },
        );
      } catch {
        return [];
      }
    },
    "Series",
  );
}

async function fetchBedethequeAlbumByUrl(
  url: string,
): Promise<BedethequeAlbum | null> {
  const html = await fetchBedethequeHtml(url);
  if (!html) return null;
  return parseBedethequeAlbumPage(html, url);
}

export { fetchBedethequeAlbumByUrl };

const MAX_SERIES_CANDIDATES_PER_QUERY = 3;

async function fetchBedethequeAlbumForTitle(
  query: string,
): Promise<BedethequeAlbum | null> {
  const horsSerie = hasHorsSerieMarker(query);
  // A hors-série subtitle's "Tome N" is not a series position; matching it
  // against the numbered sequence would return the regular n°N album.
  const issueNumber = horsSerie
    ? null
    : (volumeNumberFromTitle(query) ??
      trailingVolumeNumber(query)?.number ??
      null);

  for (const seriesQuery of buildSeriesSearchQueries(query)) {
    const candidates = await searchBedethequeSeries(seriesQuery);
    const rankedSeries = rankBedethequeSeriesCandidates(
      query,
      candidates,
    ).slice(0, MAX_SERIES_CANDIDATES_PER_QUERY);

    for (const series of rankedSeries) {
      const seriesHtml = await fetchBedethequeHtml(
        bedethequeAlbumsPageUrl(series),
      );
      if (!seriesHtml) continue;

      const albumPath = horsSerie
        ? pickBedethequeHorsSerieAlbumPath(
            parseBedethequeSeriesAlbumEntries(seriesHtml),
            query,
          )
        : pickBedethequeAlbumLink(
            parseBedethequeSeriesAlbumLinks(seriesHtml),
            issueNumber,
          );
      if (!albumPath) continue;

      const album = await fetchBedethequeAlbumByUrl(
        absoluteBedethequeUrl(albumPath)!,
      );
      if (!album) continue;

      if (
        issueNumber &&
        album.issueNumber &&
        album.issueNumber !== issueNumber
      ) {
        continue;
      }

      if (
        horsSerie &&
        metadataTitleSimilarity(query, album.title) < ALBUM_TITLE_MIN_SIMILARITY
      ) {
        continue;
      }

      return album;
    }
  }

  return null;
}

export type FetchBedethequeMetadataOptions = {
  barcode?: string | null;
};

function acceptBedethequeAlbum(
  album: BedethequeAlbum | null,
  barcode?: string | null,
): BedethequeAlbum | null {
  if (!album) return null;
  if (!bedethequeAlbumMatchesBarcode(album, barcode)) return null;
  return album;
}

export async function fetchBedethequeMetadata(
  query: string,
  options: FetchBedethequeMetadataOptions = {},
): Promise<BedethequeAlbum | null> {
  const trimmed = query.trim();
  const barcode = normalizeProductBarcode(options.barcode);
  if (!trimmed && !barcode) return null;

  if (trimmed && isBedethequeAlbumUrl(trimmed)) {
    return acceptBedethequeAlbum(
      await fetchBedethequeAlbumByUrl(trimmed),
      barcode,
    );
  }

  if (trimmed && !isBedethequeBarcodeQuery(trimmed)) {
    return acceptBedethequeAlbum(
      await fetchBedethequeAlbumForTitle(trimmed),
      barcode,
    );
  }

  return null;
}

export async function getBedethequeSuggestions(
  name: string,
): Promise<string[]> {
  const trimmed = name.trim();
  if (!trimmed) return [];

  const titles: string[] = [];
  const seen = new Set<string>();

  for (const seriesQuery of buildSeriesSearchQueries(trimmed)) {
    const candidates = await searchBedethequeSeries(seriesQuery);
    for (const candidate of candidates.slice(0, 5)) {
      const label = candidate.label.trim();
      if (!label || seen.has(label)) continue;
      seen.add(label);
      titles.push(label);
      if (titles.length >= 5) return titles;
    }
  }

  return titles;
}

export function collectBedethequeMappingSignals(html: string): string[] {
  return collectHtmlMappingSignals(html);
}

export async function collectBedethequeMappingRawKeys(
  query: string,
): Promise<string[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  if (isBedethequeAlbumUrl(trimmed)) {
    const html = await fetchBedethequeHtml(trimmed);
    return html ? collectBedethequeMappingSignals(html) : [];
  }

  const album = await fetchBedethequeMetadata(trimmed);
  if (!album?.sourceUrl) return [];
  const html = await fetchBedethequeHtml(album.sourceUrl);
  return html ? collectBedethequeMappingSignals(html) : [];
}
