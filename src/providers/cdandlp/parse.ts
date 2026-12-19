import { load, type CheerioAPI } from "cheerio";

import { foldDiacritics } from "@/lib/text/fold";
import { cleanHtmlLine as cleanText } from "@/lib/text/html";
import {
  absoluteUrlFromBase,
  elementLine,
  schemaOfType,
} from "@/providers/shared/jsonLdHtml";

const CDANDLP_ORIGIN = "https://www.cdandlp.com";

/** URL format segment that maps to Placarr movies (LaserDisc). */
export const CDANDLP_LASERDISC_FORMAT = "laser-disc";

export type CdandlpSearchHit = {
  id: string;
  formatSlug: string;
  formatLabel: string;
  title: string;
  url: string;
  thumbUrl?: string;
};

export type CdandlpListing = {
  id: string;
  formatSlug: string;
  formatLabel: string;
  title: string;
  sourceUrl: string;
  barcode?: string;
  country?: string;
  year?: number;
  publisher?: string;
  priceEur?: number;
  imageUrl?: string;
};

/** Prefer large marketplace photos (`imgL`) over listing thumbs (`imgM`). */
export function upgradeCdandlpImageUrl(url: string): string {
  return url.replace(/\/imgM\//i, "/imgL/");
}

export function formatLabelFromSlug(slug: string): string {
  return slug
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function isCdandlpLaserDiscFormat(formatSlug: string): boolean {
  return formatSlug.toLowerCase() === CDANDLP_LASERDISC_FORMAT;
}

/** True when the hit fits the requested Placarr content type. */
export function cdandlpHitMatchesType(
  formatSlug: string,
  type?: string | null,
): boolean {
  const laser = isCdandlpLaserDiscFormat(formatSlug);
  if (type === "movies") return laser;
  if (type === "musics") return !laser;
  return true;
}

export function isCdandlpBlockedHtml(html: string): boolean {
  return (
    /just a moment/i.test(html) ||
    /cf-browser-verification/i.test(html) ||
    /making sure you're not a bot/i.test(html) ||
    /techaro\.lol-anubis/i.test(html)
  );
}

const LISTING_HREF =
  /^((?:https?:\/\/[^/]+)?\/(?:[a-z]{2}\/)?.+\/([a-z0-9-]+)\/r(\d+)\/?)$/i;

const NOT_A_FORMAT =
  /^(en|fr|es|de|it|jp|search|cart|account|sell|help|forum|blog)$/i;

/** Photo de la carte : CDN ou photo du vendeur, pas l'icône de format du site. */
function cardThumbUrl(src: string | undefined): string | undefined {
  const url = absoluteUrlFromBase(CDANDLP_ORIGIN, src?.trim());
  if (!url || !/^https?:\/\/[a-z0-9-]+\.cdandlp\.com\//i.test(url)) {
    return undefined;
  }
  if (/^https?:\/\/www\.cdandlp\.com\//i.test(url)) return undefined;
  return upgradeCdandlpImageUrl(url);
}

/** Titre texte de la carte (« artiste<br>titre ») quand la pochette n'a pas d'alt. */
function cardListingTitle(
  $: CheerioAPI,
  card: ReturnType<CheerioAPI>,
): string | undefined {
  const link = card.find("a.listingTitle").first();
  if (!link.length) return undefined;
  const parts = (link.html() ?? "")
    .split(/<br\s*\/?>/i)
    .map((part) => cleanText(part))
    .filter(Boolean);
  return parts.length > 0 ? parts.join(" - ") : undefined;
}

/**
 * Parse search results: product links `…/{format}/r{id}/`, each read inside
 * its own card (`.div_item_listing`) for the cover alt and photo.
 */
export function parseCdandlpSearchHits(html: string): CdandlpSearchHit[] {
  if (!html || isCdandlpBlockedHtml(html)) return [];

  const $ = load(html);
  const hits: CdandlpSearchHit[] = [];
  const seen = new Set<string>();

  for (const anchor of $("a[href]").toArray()) {
    const match = $(anchor).attr("href")?.trim().match(LISTING_HREF);
    const hrefRaw = match?.[1];
    const formatSlug = match?.[2]?.toLowerCase();
    const id = match?.[3];
    if (!hrefRaw || !formatSlug || !id) continue;
    if (seen.has(id)) continue;
    // Skip nav / filter junk that isn't a listing format path.
    if (NOT_A_FORMAT.test(formatSlug)) continue;
    const href = absoluteUrlFromBase(CDANDLP_ORIGIN, hrefRaw);
    if (!href) continue;
    seen.add(id);

    // La pochette est dans la zone photo de la carte (le reste de la carte
    // porte d'autres images : note du vendeur, drapeaux).
    const card = $(anchor).closest(".div_item_listing");
    const photoZone = card.find(".listingImg_responsive");
    const image = (photoZone.length ? photoZone : $(anchor))
      .find("img[alt]")
      .first();
    const alt = cleanText(image.attr("alt")) || undefined;
    const thumb = cardThumbUrl(image.attr("src"));
    const title =
      alt
        ?.replace(/\s*-\s*Laser Disc\s*$/i, "")
        .replace(/\s+/g, " ")
        .trim() ||
      cardListingTitle($, card) ||
      `Item ${id}`;

    hits.push({
      id,
      formatSlug,
      formatLabel: formatLabelFromSlug(formatSlug),
      title,
      url: href.replace(/\/en\//i, "/").replace(/([^:]\/)\/+/g, "$1"),
      thumbUrl: thumb,
    });
  }

  return hits;
}

export function pickBestCdandlpHit(
  hits: CdandlpSearchHit[],
  query: string,
  type?: string | null,
): CdandlpSearchHit | null {
  const filtered = hits.filter((hit) =>
    cdandlpHitMatchesType(hit.formatSlug, type),
  );
  if (filtered.length === 0) return null;

  const q = foldDiacritics(query)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  if (!q || /^\d{8,14}$/.test(q.replace(/\s+/g, ""))) {
    return filtered[0] ?? null;
  }

  const tokens = q.split(/\s+/).filter((t) => t.length > 1);
  let best: CdandlpSearchHit | null = null;
  let bestScore = -1;
  for (const hit of filtered) {
    const title = foldDiacritics(hit.title)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ");
    let score = 0;
    if (title.includes(q)) score += 10;
    for (const token of tokens) {
      if (title.includes(token)) score += 2;
    }
    if (score > bestScore) {
      bestScore = score;
      best = hit;
    }
  }
  return bestScore > 0 ? best : (filtered[0] ?? null);
}

function parseJsonLdProduct($: CheerioAPI): Record<string, unknown> | null {
  return schemaOfType($, ["product"]) ?? null;
}

function ogContent($: CheerioAPI, property: string): string | undefined {
  return (
    $(`meta[property="${property}"]`).first().attr("content")?.trim() ||
    undefined
  );
}

/** Valeur d'une ligne « titre_info / valeur_info » de la fiche (« Année »). */
function infoValue($: CheerioAPI, labels: string[]): string | undefined {
  const wanted = labels.map((label) => foldDiacritics(label).toLowerCase());
  for (const title of $(".titre_info").toArray()) {
    const label = foldDiacritics(elementLine($(title)) ?? "").toLowerCase();
    if (!wanted.includes(label)) continue;
    const value = elementLine($(title).nextAll(".valeur_info").first());
    if (value) return value;
  }
  return undefined;
}

function propertyValue(
  product: Record<string, unknown>,
  name: string,
): string | undefined {
  const props = product.additionalProperty;
  if (!Array.isArray(props)) return undefined;
  for (const prop of props) {
    if (!prop || typeof prop !== "object") continue;
    const row = prop as { name?: unknown; value?: unknown };
    if (String(row.name || "").toLowerCase() !== name.toLowerCase()) continue;
    return cleanText(String(row.value ?? ""));
  }
  return undefined;
}

function parsePressage(value?: string): {
  barcode?: string;
  country?: string;
} {
  if (!value) return {};
  const digits = value.match(/\b(\d{8,14})\b/)?.[1];
  const country = value
    .replace(/\b\d{8,14}\b/, "")
    .replace(/^[\s\-–—:]+|[\s\-–—:]+$/g, "")
    .trim();
  return {
    barcode: digits,
    country: country || undefined,
  };
}

/**
 * Normalize marketplace listing titles:
 * "Walt Disney - Toy story – Toy story LD laserdisc france (Laser Disc)" → "Toy story"
 */
export function cleanListingTitle(raw: string): string | undefined {
  let title = cleanText(raw);
  if (!title) return undefined;
  title = title
    .replace(/\s*\((?:laser\s*disc|lp|cd|vinyl|7"|12")\)\s*$/i, "")
    .trim();

  const enDashParts = title.split(/\s*[–—]\s*/);
  if (enDashParts.length >= 2) {
    const last = enDashParts[enDashParts.length - 1]?.trim() || "";
    const head = enDashParts[0]?.trim() || "";
    title = /laser\s*disc|laserdisc|\bld\b/i.test(last) ? head : last;
  }

  const artistTitle = title.split(/\s+-\s+/);
  if (artistTitle.length >= 2) {
    const rest = artistTitle.slice(1).join(" - ").trim();
    if (rest.length >= 2) title = rest;
  }

  return title.replace(/\s+/g, " ").trim() || undefined;
}

function listingIdFromUrl(url: string): string | undefined {
  return /\/r(\d+)\/?/i.exec(url)?.[1];
}

function formatSlugFromUrl(url: string): string | undefined {
  return /\/([a-z0-9-]+)\/r\d+\/?/i.exec(url)?.[1]?.toLowerCase();
}

/**
 * Parse a product detail page (JSON-LD Product + og:image fallback).
 */
export function parseCdandlpProductPage(
  html: string,
  sourceUrl: string,
): CdandlpListing | null {
  if (!html || isCdandlpBlockedHtml(html)) return null;

  const $ = load(html);
  const product = parseJsonLdProduct($);
  const ogTitle = cleanText(ogContent($, "og:title"));
  const ogImage = absoluteUrlFromBase(CDANDLP_ORIGIN, ogContent($, "og:image"));
  const ogUrl = absoluteUrlFromBase(
    CDANDLP_ORIGIN,
    ogContent($, "og:url") || sourceUrl,
  );

  const id =
    (typeof product?.sku === "string" ? product.sku : undefined) ||
    listingIdFromUrl(ogUrl || sourceUrl);
  if (!id) return null;

  const formatSlug =
    formatSlugFromUrl(ogUrl || sourceUrl) || CDANDLP_LASERDISC_FORMAT;
  const formatLabel = formatLabelFromSlug(formatSlug);

  const title = cleanListingTitle(
    cleanText(typeof product?.name === "string" ? product.name : undefined) ||
      ogTitle ||
      "",
  );
  if (!title) return null;

  const pressage = parsePressage(propertyValue(product || {}, "Pressage"));
  const brand =
    product?.brand && typeof product.brand === "object"
      ? cleanText(String((product.brand as { name?: unknown }).name ?? ""))
      : undefined;

  const images = product?.image;
  const imageFromLd = Array.isArray(images)
    ? absoluteUrlFromBase(
        CDANDLP_ORIGIN,
        typeof images[0] === "string" ? images[0] : undefined,
      )
    : absoluteUrlFromBase(
        CDANDLP_ORIGIN,
        typeof images === "string" ? images : undefined,
      );

  const offers = product?.offers;
  let priceEur: number | undefined;
  if (offers && typeof offers === "object") {
    const offer = offers as { price?: unknown; priceCurrency?: unknown };
    const currency = String(offer.priceCurrency || "EUR").toUpperCase();
    const price = Number.parseFloat(String(offer.price ?? ""));
    if (currency === "EUR" && Number.isFinite(price) && price > 0) {
      priceEur = price;
    }
  }

  // Seul le champ « Année » de la fiche date le pressage : la description
  // reprend le titre (« Montreux 1971 », « 1963-1983 ») et le haut de page
  // porte l'espace de noms XHTML (« …/1999/xhtml »).
  const yearMatch = /\b(?:19|20)\d{2}\b/.exec(
    infoValue($, ["Année", "Year"]) ?? "",
  );

  return {
    id,
    formatSlug,
    formatLabel,
    title,
    sourceUrl:
      ogUrl || absoluteUrlFromBase(CDANDLP_ORIGIN, sourceUrl) || sourceUrl,
    barcode: pressage.barcode,
    country: pressage.country,
    year: yearMatch ? Number(yearMatch[0]) : undefined,
    publisher: brand,
    priceEur,
    imageUrl: imageFromLd
      ? upgradeCdandlpImageUrl(imageFromLd)
      : ogImage
        ? upgradeCdandlpImageUrl(ogImage)
        : undefined,
  };
}
