import { load, type CheerioAPI } from "cheerio";

import { runWithConcurrency } from "@/lib/async";
import { fetchGetWithFlareFallback } from "@/lib/http/scrapeFetch";

import {
  gameProductIdentityMismatch,
  isMetadataTitleAligned,
  metadataTitleMatchScore,
} from "@/core/enrich/titleMatching";
import { detectVideoGamePlatformKey } from "@/core/identify/platforms/platforms";
import { resolveLocaleRegion } from "@/core/locale/preference";
import {
  promoteGeedieSearchEvidence,
  readGeedieSearchEvidence,
} from "./durableEvidence";
import { CHROME_USER_AGENT } from "@/lib/http/userAgents";
import { alignmentNamesWithBaseTitles } from "@/core/enrich/titles/gameEditionVariant";
import { uniqueSearchQueries } from "@/core/enrich/search/query";
import {
  absoluteUrlFromBase,
  firstSchemaStringValue,
  parseJsonLdBlocks,
  schemaTypes,
} from "@/providers/shared/jsonLdHtml";

const GEEDIE_BASE_URL = "https://geedie.lt";
const MAX_GEEDIE_GALLERY_FETCHES = 6;
const GEEDIE_GALLERY_CONCURRENCY = 3;
const HEADERS = {
  "User-Agent": CHROME_USER_AGENT,
  Accept:
    "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9,fr;q=0.8",
};

export interface GeedieSearchHit {
  title: string;
  productUrl: string;
  thumbnailUrl: string;
}

export interface GeedieProduct {
  title: string;
  productUrl: string;
  coverUrl?: string | null;
  barcode?: string | null;
  productId?: string;
  countryOfRelease?: string | null;
}

export interface GeedieGalleryItem {
  title: string;
  productUrl: string;
  coverUrl: string;
  role: string;
  barcode?: string | null;
}

export interface GeedieGalleryResult {
  title: string;
  productUrl: string;
  coverUrl?: string | null;
  barcode?: string | null;
  productId?: string;
  items: GeedieGalleryItem[];
}

/**
 * Rubrique de la place de marché pour une plateforme. Geedie ne vend que du
 * PlayStation, Xbox et Nintendo : une autre plateforme reconnue (Atari,
 * Sega…) n'a pas de rubrique, `null`. Sans plateforme, PlayStation.
 */
function marketplaceCategory(platform?: string | null): string | null {
  const key = detectVideoGamePlatformKey(platform || "");
  if (!key) return "playstation";
  if (
    key &&
    ["ps5", "ps4", "ps3", "ps2", "ps1", "psp", "psvita"].includes(key)
  ) {
    return "playstation";
  }
  if (key && key.startsWith("xbox")) return "xbox";
  if (
    key &&
    [
      "switch",
      "switch2",
      "wii",
      "wiiu",
      "nes",
      "snes",
      "n64",
      "gamecube",
      "ds",
      "3ds",
      "gb",
      "gbc",
      "gba",
    ].includes(key)
  ) {
    return "nintendo";
  }
  return null;
}

export function upgradeGeedieImageUrl(url?: string | null): string | undefined {
  if (!url?.trim()) return undefined;
  const trimmed = url.trim();
  if (trimmed.startsWith("/")) {
    return `${GEEDIE_BASE_URL}${trimmed}`;
  }
  return trimmed.replace(/\/thumbnail$/, "/public");
}

const PRODUCT_LINK = "a.text-gray-700[href]";
const PRODUCT_THUMBNAIL = "img[src][alt]";

export function parseGeedieSearchResults(html: string): GeedieSearchHit[] {
  const $ = load(html);
  const hits: GeedieSearchHit[] = [];
  const seen = new Set<string>();

  for (const element of $(PRODUCT_LINK)) {
    const link = $(element);
    const productUrl = absoluteUrlFromBase(GEEDIE_BASE_URL, link.attr("href"));
    if (
      !productUrl?.startsWith(`${GEEDIE_BASE_URL}/en/`) ||
      productUrl.includes("#")
    ) {
      continue;
    }

    // The marketplace wraps each card in a group. Older markup can put
    // the thumbnail directly before its product link.
    const card = link.closest(".group");
    const thumbnail = card.length
      ? card.find(PRODUCT_THUMBNAIL).first()
      : link.prev(PRODUCT_THUMBNAIL);
    const title = (thumbnail.attr("alt")?.trim() || link.text())
      .replace(/\s+/g, " ")
      .trim()
      .replace(/\s+cover$/i, "");
    const key = productUrl.toLowerCase();
    if (!title || seen.has(key)) continue;
    seen.add(key);
    hits.push({
      title,
      productUrl,
      thumbnailUrl: upgradeGeedieImageUrl(thumbnail.attr("src")) ?? "",
    });
  }

  return hits;
}

function platformSlugPrefix(platform?: string | null): string | null {
  const key = detectVideoGamePlatformKey(platform || "");
  if (!key) return null;
  if (key === "switch2") return "switch";
  return key;
}

const GEEDIE_SEARCH_TITLE_MIN_SCORE = 0.58;

function isGeedieHitPlatformCompatible(
  platform: string | undefined,
  hit: GeedieSearchHit,
): boolean {
  const requested = platformSlugPrefix(platform);
  if (!requested) return true;

  const slug = hit.productUrl.split("/").pop()?.toLowerCase() || "";
  const detected = detectVideoGamePlatformKey(`${hit.title} ${slug}`);
  if (!detected) return true;
  if (requested === detected) return true;
  if (
    (requested === "switch" || requested === "switch2") &&
    (detected === "switch" || detected === "switch2")
  ) {
    return true;
  }
  return false;
}

function geedieSearchHitMatchesRequestedTitle(
  alignmentNames: string[],
  hit: GeedieSearchHit,
): boolean {
  return isMetadataTitleAligned(
    { title: hit.title },
    alignmentNames,
    GEEDIE_SEARCH_TITLE_MIN_SCORE,
  );
}

function isGeedieHitAligned(
  alignmentNames: string[],
  platform: string | undefined,
  hit: GeedieSearchHit,
): boolean {
  if (!isGeedieHitPlatformCompatible(platform, hit)) return false;
  return (
    scoreSearchHit(alignmentNames, platform, hit) >= 0.52 &&
    geedieSearchHitMatchesRequestedTitle(alignmentNames, hit)
  );
}

function scoreSearchHit(
  alignmentNames: string[],
  platform: string | undefined,
  hit: GeedieSearchHit,
): number {
  if (
    alignmentNames.some((name) =>
      gameProductIdentityMismatch([name], hit.title),
    )
  ) {
    return -1;
  }

  let titleScore = 0;
  for (const name of alignmentNames) {
    titleScore = Math.max(
      titleScore,
      metadataTitleMatchScore({ title: hit.title }, [name]),
    );
  }

  const slug = hit.productUrl.split("/").pop()?.toLowerCase() || "";
  let score = titleScore;

  const prefix = platformSlugPrefix(platform);
  if (prefix) {
    const hitPlatform = detectVideoGamePlatformKey(`${hit.title} ${slug}`);
    if (slug.startsWith(`${prefix}-`) || slug.includes(`-${prefix}-`)) {
      score += 0.12;
    } else if (
      slug.startsWith("switch-") &&
      (prefix === "switch" || prefix === "switch2")
    ) {
      score += 0.08;
    } else if (hitPlatform && hitPlatform !== prefix) {
      score -= 0.35;
    } else if (/^(ps\d|xbox|switch|wii|3ds|ds)-/.test(slug)) {
      score -= 0.2;
    }
  }

  return score;
}

export function pickBestGeedieSearchHit(
  query: string,
  platform: string | undefined,
  hits: GeedieSearchHit[],
  alignmentQueries: string[] = [],
): GeedieSearchHit | null {
  const aligned = pickAlignedGeedieSearchHits(
    query,
    platform,
    hits,
    alignmentQueries,
    1,
  );
  return aligned[0] ?? null;
}

export function pickAlignedGeedieSearchHits(
  query: string,
  platform: string | undefined,
  hits: GeedieSearchHit[],
  alignmentQueries: string[] = [],
  limit = MAX_GEEDIE_GALLERY_FETCHES,
): GeedieSearchHit[] {
  if (hits.length === 0) return [];

  const alignmentNames = alignmentNamesWithBaseTitles(query, alignmentQueries);
  const ranked = hits
    .map((hit) => ({
      hit,
      score: scoreSearchHit(alignmentNames, platform, hit),
    }))
    .filter(
      (entry) =>
        entry.score >= 0.52 &&
        isGeedieHitPlatformCompatible(platform, entry.hit) &&
        geedieSearchHitMatchesRequestedTitle(alignmentNames, entry.hit),
    )
    .sort((a, b) => b.score - a.score);

  const selected: GeedieSearchHit[] = [];
  const seenUrls = new Set<string>();

  for (const entry of ranked) {
    const key = entry.hit.productUrl.toLowerCase();
    if (seenUrls.has(key)) continue;
    seenUrls.add(key);
    selected.push(entry.hit);
    if (selected.length >= limit) break;
  }

  return selected;
}

export function preferGeedieHitsWithBarcode(
  hits: GeedieSearchHit[],
  barcode?: string | null,
): GeedieSearchHit[] {
  const cleaned = (barcode || "").replace(/\D/g, "");
  if (cleaned.length < 12 || hits.length === 0) return hits;

  const withBarcode: GeedieSearchHit[] = [];
  const rest: GeedieSearchHit[] = [];
  for (const hit of hits) {
    if (hit.productUrl.includes(cleaned)) withBarcode.push(hit);
    else rest.push(hit);
  }
  return withBarcode.length > 0 ? [...withBarcode, ...rest] : hits;
}

export function inferGeedieAttachmentRole(
  hit: GeedieSearchHit,
  product: GeedieProduct,
): string {
  // Geedie announces the edition's region on the product page as a structured
  // "Country of release" field (e.g. Japan, France, United States). Trust that
  // declared value first: accurate region labelling then lets the shared
  // regionRank ordering place, say, a JP cover below the PAL ones on its own
  // merits, instead of every Geedie cover silently defaulting to "eu".
  const announced = resolveLocaleRegion(product.countryOfRelease);
  if (announced) return announced;

  const hay = `${hit.title} ${product.title} ${hit.productUrl}`;
  if (/\b(japan|japanese|jpn|asia)\b/i.test(hay)) return "jp";
  if (/\b(usa|us version|ntsc-u)\b/i.test(hay)) return "us";
  if (/\b(uk|united kingdom)\b/i.test(hay)) return "uk";
  if (/\b(french|france|\bfr\b)\b/i.test(hay)) return "fr";
  if (/\b(europe|european|pal|\beu\b)\b/i.test(hay)) return "eu";
  return "eu";
}

function dedupeGeedieSearchHits(hits: GeedieSearchHit[]): GeedieSearchHit[] {
  const seen = new Set<string>();
  const unique: GeedieSearchHit[] = [];
  for (const hit of hits) {
    const key = hit.productUrl.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(hit);
  }
  return unique;
}

async function resolveGeedieGalleryItem(
  hit: GeedieSearchHit,
  alignmentNames: string[],
  platform?: string,
): Promise<GeedieGalleryItem | null> {
  const detailed = await fetchGeedieProduct(hit.productUrl);
  const coverUrl =
    detailed?.coverUrl || upgradeGeedieImageUrl(hit.thumbnailUrl) || null;
  if (!coverUrl) return null;

  const product = detailed ?? {
    title: hit.title,
    productUrl: hit.productUrl,
    coverUrl,
  };

  const verificationHit: GeedieSearchHit = {
    title: product.title,
    productUrl: product.productUrl,
    thumbnailUrl: coverUrl,
  };
  if (!isGeedieHitAligned(alignmentNames, platform, verificationHit)) {
    return null;
  }

  return {
    title: product.title,
    productUrl: product.productUrl,
    coverUrl,
    role: inferGeedieAttachmentRole(hit, product),
    barcode: product.barcode ?? null,
  };
}

export function parseGeedieCountryOfRelease(
  html: string | CheerioAPI,
): string | null {
  const $ = typeof html === "string" ? load(html) : html;
  const label = $("div")
    .filter((_, element) =>
      /^country of release$/i.test($(element).text().trim()),
    )
    .next();
  const link = label.find("a").first();
  return link.attr("title")?.trim() || link.text().trim() || null;
}

export function parseGeedieProductPage(
  html: string,
  productUrl: string,
): GeedieProduct | null {
  const $ = load(html);
  const schemas = parseJsonLdBlocks($);
  const payload =
    schemas.find((schema) =>
      schemaTypes(schema["@type"]).some(
        (type) => type.toLowerCase() === "product",
      ),
    ) ??
    schemas.find(
      (schema) => !schema["@type"] && typeof schema.name === "string",
    );
  const title = firstSchemaStringValue(payload?.name);
  if (!title) return null;

  const imageFromJson = upgradeGeedieImageUrl(
    typeof payload?.image === "string" ? payload.image : undefined,
  );
  // The gallery's currentImage is the full-resolution catalog render.
  const galleryCover = html.match(/currentImage:\s*'(https?:\/\/[^']+)'/)?.[1];
  // Seller photos can show glare and perspective. Keep them as a fallback
  // for listings with no catalog image.
  const collectableImage = html.match(
    /https:\/\/geedie\.lt\/storage\/collectables\/\d+\/[^"'\\]+/,
  )?.[0];

  return {
    title,
    productUrl,
    coverUrl:
      upgradeGeedieImageUrl(galleryCover) ||
      imageFromJson ||
      collectableImage ||
      null,
    barcode:
      typeof payload?.gtin13 === "string" ? payload.gtin13 || null : null,
    productId: productUrl.split("/").pop() || undefined,
    countryOfRelease: parseGeedieCountryOfRelease($),
  };
}

export async function searchGeedieProducts(
  query: string,
  platform?: string,
): Promise<GeedieSearchHit[]> {
  const category = marketplaceCategory(platform);
  if (!category) return [];
  const url = `${GEEDIE_BASE_URL}/en/marketplace/${category}?search=${encodeURIComponent(query)}`;

  const fromEvidence = await readGeedieSearchEvidence(url);
  if (fromEvidence) {
    console.info(`[Geedie] Search evidence hit for ${url}`);
    return fromEvidence;
  }

  const response = await fetchGetWithFlareFallback(url, {
    headers: HEADERS,
    timeout: 12_000,
    validateStatus: (status) => status < 500,
  });
  if (response.status >= 400 || !response.data) return [];
  const hits = parseGeedieSearchResults(String(response.data));
  await promoteGeedieSearchEvidence(url, hits);
  return hits;
}

export async function fetchGeedieProduct(
  productUrl: string,
): Promise<GeedieProduct | null> {
  const response = await fetchGetWithFlareFallback(productUrl, {
    headers: HEADERS,
    timeout: 12_000,
    validateStatus: (status) => status < 500,
  });
  if (response.status >= 400 || !response.data) return null;
  return parseGeedieProductPage(String(response.data), productUrl);
}

export async function fetchGeedieGallery(
  queryOrQueries: string | string[],
  platform?: string,
  barcode?: string | null,
): Promise<GeedieGalleryResult | null> {
  const cleanedBarcode = (barcode || "").replace(/\D/g, "");
  const hasBarcode = cleanedBarcode.length >= 12;
  const queries = uniqueSearchQueries(queryOrQueries, 6).slice(
    0,
    hasBarcode ? 1 : 3,
  );
  if (queries.length === 0) return null;

  const alignmentNames = alignmentNamesWithBaseTitles(
    queries[0],
    queries.slice(1),
  );
  const items: GeedieGalleryItem[] = [];
  const seenCovers = new Set<string>();

  const pushItem = (item: GeedieGalleryItem) => {
    const coverKey = item.coverUrl.trim().toLowerCase();
    if (!coverKey || seenCovers.has(coverKey)) return;
    seenCovers.add(coverKey);
    items.push(item);
  };

  // Search-first: never invent `{platform}-{slug}-{ean}` product URLs (soft-404 spray).
  // Prefer marketplace SearchYield rows that already embed the EAN in the slug.
  const searchHits: GeedieSearchHit[] = [];
  for (const query of queries) {
    const hits = await searchGeedieProducts(query, platform);
    searchHits.push(...hits);
  }

  const alignedHits = preferGeedieHitsWithBarcode(
    pickAlignedGeedieSearchHits(
      queries[0],
      platform,
      dedupeGeedieSearchHits(searchHits),
      queries,
    ),
    cleanedBarcode,
  );

  // Chaque fiche passe par le solver (~5 s) : ouvertes en parallèle, bornées
  // par la concurrence du solver et la cadence du host, gardées dans l'ordre.
  const resolved = await runWithConcurrency(
    alignedHits.slice(0, MAX_GEEDIE_GALLERY_FETCHES),
    GEEDIE_GALLERY_CONCURRENCY,
    (hit) => resolveGeedieGalleryItem(hit, alignmentNames, platform),
  );
  for (const item of resolved) {
    if (item) pushItem(item);
  }

  if (items.length === 0) return null;

  const primary = items[0];
  return {
    title: primary.title,
    productUrl: primary.productUrl,
    coverUrl: primary.coverUrl,
    barcode: primary.barcode ?? undefined,
    productId: primary.productUrl.split("/").pop(),
    items,
  };
}

export async function fetchFromGeedie(
  queryOrQueries: string | string[],
  platform?: string,
  barcode?: string | null,
): Promise<GeedieProduct | null> {
  const gallery = await fetchGeedieGallery(queryOrQueries, platform, barcode);
  if (!gallery) return null;

  return {
    title: gallery.title,
    productUrl: gallery.productUrl,
    coverUrl: gallery.coverUrl,
    barcode: gallery.barcode,
    productId: gallery.productId,
  };
}

export async function pingGeedie(): Promise<boolean> {
  try {
    const response = await fetchGetWithFlareFallback(
      `${GEEDIE_BASE_URL}/en/marketplace/playstation`,
      {
        headers: HEADERS,
        timeout: 8_000,
        validateStatus: (status) => status < 500,
      },
    );
    return response.status < 400;
  } catch {
    return false;
  }
}
