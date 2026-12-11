import { httpGet, isAxiosError } from "@/lib/http/httpClient";
import { editDistance } from "@/lib/text/editDistance";

import { isMetadataTitleAligned } from "@/core/enrich/titleMatching";
import { normalizeProductBarcode } from "@/core/identify/normalize";
import type { MetadataFact, MetadataResult } from "@/types/metadataProvider";
import { METADATA_TITLE_ALIGN_FLOOR } from "@/core/enrich/titles/identityThresholds";
import { readEnv } from "@/lib/env";
import { createLog } from "@/lib/log";
import { countFactText } from "@/providers/shared/factText";

const googleBooksLog = createLog("GoogleBooks");

const BASE_URL = "https://www.googleapis.com/books/v1/volumes";

interface GoogleBooksVolumeInfo {
  title?: string;
  subtitle?: string;
  authors?: string[];
  publisher?: string;
  publishedDate?: string;
  description?: string;
  industryIdentifiers?: Array<{ type?: string; identifier?: string }>;
  pageCount?: number;
  printType?: string;
  maturityRating?: string;
  categories?: string[];
  averageRating?: number;
  ratingsCount?: number;
  language?: string;
  previewLink?: string;
  infoLink?: string;
  canonicalVolumeLink?: string;
  imageLinks?: {
    smallThumbnail?: string;
    thumbnail?: string;
    small?: string;
    medium?: string;
    large?: string;
    extraLarge?: string;
  };
  readingModes?: {
    text?: boolean;
    image?: boolean;
  };
}

interface GoogleBooksVolume {
  id?: string;
  volumeInfo?: GoogleBooksVolumeInfo;
}

interface GoogleBooksResponse {
  items?: GoogleBooksVolume[];
}

function secureImageUrl(url?: string): string | undefined {
  if (!url) return undefined;
  return url.replace(/^http:/i, "https:");
}

async function resolveGoogleBooksCoverUrl(
  imageLinks?: GoogleBooksVolumeInfo["imageLinks"],
): Promise<string | undefined> {
  if (!imageLinks) return undefined;

  const { fetchRemoteImageBuffer } =
    await import("@/core/enrich/media/remoteFetch");
  const { isUnavailableCoverPlaceholderBuffer } =
    await import("@/core/enrich/media/coverPlaceholder.server");

  const candidates = [
    imageLinks.extraLarge,
    imageLinks.large,
    imageLinks.medium,
    imageLinks.small,
    imageLinks.thumbnail,
    imageLinks.smallThumbnail,
  ]
    .map(secureImageUrl)
    .filter((url): url is string => Boolean(url));

  const seen = new Set<string>();
  for (const url of candidates) {
    if (seen.has(url)) continue;
    seen.add(url);

    const fetched = await fetchRemoteImageBuffer(url);
    if (!fetched) continue;
    if (await isUnavailableCoverPlaceholderBuffer(fetched.buffer)) continue;
    return url;
  }

  return undefined;
}

function parsePublishedDate(value?: string): string | undefined {
  if (!value) return undefined;
  if (/^\d{4}$/.test(value)) return `${value}-01-01`;
  if (/^\d{4}-\d{2}$/.test(value)) return `${value}-01`;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  return undefined;
}

function pickIsbn(
  identifiers: GoogleBooksVolumeInfo["industryIdentifiers"],
): string | null {
  if (!Array.isArray(identifiers)) return null;
  const isbn13 = identifiers.find(
    (entry) => entry?.type === "ISBN_13",
  )?.identifier;
  const isbn10 = identifiers.find(
    (entry) => entry?.type === "ISBN_10",
  )?.identifier;
  return (
    normalizeProductBarcode(isbn13) || normalizeProductBarcode(isbn10) || null
  );
}

function buildGoogleBooksFacts(
  volumeInfo: GoogleBooksVolumeInfo,
  volumeId?: string,
): MetadataFact[] {
  const facts: MetadataFact[] = [];

  if (volumeId) {
    facts.push({
      kind: "external-link",
      label: "Google Books",
      value: "Voir la fiche",
      url: `https://books.google.com/books?id=${volumeId}`,
      source: "googlebooks",
      confidence: 0.68,
      priority: 38,
    });
  }

  if (typeof volumeInfo.infoLink === "string" && volumeInfo.infoLink.trim()) {
    facts.push({
      kind: "source-url",
      label: "Google Books",
      value: volumeInfo.infoLink.trim(),
      url: volumeInfo.infoLink.trim(),
      source: "googlebooks",
      confidence: 0.64,
      priority: 24,
    });
  }

  const previewLink = volumeInfo.previewLink?.trim();
  if (previewLink) {
    facts.push({
      kind: "external-link",
      label: "Aperçu",
      value: "Lire un extrait",
      url: previewLink,
      source: "googlebooks",
      confidence: 0.58,
      priority: 22,
    });
  }

  const canonicalLink = volumeInfo.canonicalVolumeLink?.trim();
  if (
    canonicalLink &&
    canonicalLink !== volumeInfo.infoLink?.trim() &&
    canonicalLink !== previewLink
  ) {
    facts.push({
      kind: "source-url",
      label: "Fiche canonique",
      value: canonicalLink,
      url: canonicalLink,
      source: "googlebooks",
      confidence: 0.6,
      priority: 20,
    });
  }

  const readingModes = volumeInfo.readingModes;
  if (readingModes && (readingModes.text || readingModes.image)) {
    const modes = [
      readingModes.text ? "Texte" : null,
      readingModes.image ? "Illustrations" : null,
    ].filter(Boolean);
    if (modes.length > 0) {
      facts.push({
        kind: "format",
        label: "Modes de lecture",
        value: modes.join(" + "),
        source: "googlebooks",
        confidence: 0.55,
        priority: 28,
      });
    }
  }

  if (
    Array.isArray(volumeInfo.categories) &&
    volumeInfo.categories.length > 0
  ) {
    facts.push({
      kind: "genre",
      label: "Catégories",
      value: volumeInfo.categories.slice(0, 4).join(" • "),
      source: "googlebooks",
      confidence: 0.62,
      priority: 34,
    });
  }

  if (typeof volumeInfo.language === "string" && volumeInfo.language.trim()) {
    facts.push({
      kind: "language",
      label: "Langue",
      value: volumeInfo.language.trim().toUpperCase(),
      source: "googlebooks",
      confidence: 0.6,
      priority: 32,
    });
  }

  if (
    typeof volumeInfo.averageRating === "number" &&
    volumeInfo.averageRating > 0
  ) {
    const count =
      typeof volumeInfo.ratingsCount === "number" && volumeInfo.ratingsCount > 0
        ? ` (${countFactText(volumeInfo.ratingsCount)} avis)`
        : "";
    facts.push({
      kind: "rating",
      label: "Google Books",
      value: `${volumeInfo.averageRating.toFixed(1)}/5${count}`,
      source: "googlebooks",
      confidence: 0.66,
      priority: 70,
    });
  }

  const isbn13 = volumeInfo.industryIdentifiers?.find(
    (entry) => entry?.type === "ISBN_13",
  )?.identifier;
  if (isbn13) {
    facts.push({
      kind: "identifier",
      label: "ISBN-13",
      value: isbn13,
      source: "googlebooks",
      confidence: 0.7,
      priority: 40,
    });
  }

  const isbn10 = volumeInfo.industryIdentifiers?.find(
    (entry) => entry?.type === "ISBN_10",
  )?.identifier;
  if (isbn10) {
    facts.push({
      kind: "identifier",
      label: "ISBN-10",
      value: isbn10,
      source: "googlebooks",
      confidence: 0.68,
      priority: 38,
    });
  }

  const printTypeLabel: Record<string, string> = {
    BOOK: "Livre",
    MAGAZINE: "Magazine",
  };
  if (typeof volumeInfo.printType === "string" && volumeInfo.printType.trim()) {
    facts.push({
      kind: "format",
      label: "Type",
      value: printTypeLabel[volumeInfo.printType] ?? volumeInfo.printType,
      source: "googlebooks",
      confidence: 0.62,
      priority: 30,
    });
  }

  if (volumeInfo.maturityRating === "MATURE") {
    facts.push({
      kind: "content-warning",
      label: "Public",
      value: "Réservé aux adultes",
      source: "googlebooks",
      confidence: 0.7,
      priority: 45,
    });
  } else if (volumeInfo.maturityRating === "NOT_MATURE") {
    facts.push({
      kind: "content-warning",
      label: "Public",
      value: "Tout public",
      source: "googlebooks",
      confidence: 0.62,
      priority: 42,
    });
  }

  return facts;
}

async function mapVolumeToMetadata(
  volume: GoogleBooksVolume,
  barcode?: string | null,
): Promise<MetadataResult | null> {
  const volumeInfo = volume.volumeInfo;
  if (!volumeInfo?.title?.trim()) return null;

  const title = volumeInfo.subtitle?.trim()
    ? `${volumeInfo.title.trim()}: ${volumeInfo.subtitle.trim()}`
    : volumeInfo.title.trim();

  const imageUrl = await resolveGoogleBooksCoverUrl(volumeInfo.imageLinks);

  const discoveredBarcode =
    normalizeProductBarcode(barcode) ||
    pickIsbn(volumeInfo.industryIdentifiers);

  const facts = buildGoogleBooksFacts(volumeInfo, volume.id);

  return {
    title,
    barcode: discoveredBarcode,
    authors: (volumeInfo.authors || []).map((name) => ({ name })),
    publishers: volumeInfo.publisher ? [{ name: volumeInfo.publisher }] : [],
    pageCount:
      typeof volumeInfo.pageCount === "number" && volumeInfo.pageCount > 0
        ? volumeInfo.pageCount
        : undefined,
    description: volumeInfo.description?.trim() || undefined,
    releaseDate: parsePublishedDate(volumeInfo.publishedDate),
    imageUrl,
    attachments: imageUrl
      ? [{ type: "cover", url: imageUrl, source: "googlebooks" }]
      : [],
    facts: facts.length > 0 ? facts : undefined,
    externalIds: { googlebooks: volume.id },
  };
}

function volumeDisplayTitle(volume: GoogleBooksVolume): string {
  const info = volume.volumeInfo;
  if (!info?.title) return "";
  return info.subtitle?.trim()
    ? `${info.title.trim()}: ${info.subtitle.trim()}`
    : info.title.trim();
}

function pickBestVolume(
  volumes: GoogleBooksVolume[],
  name: string,
  barcode?: string | null,
): GoogleBooksVolume | null {
  if (volumes.length === 0) return null;

  const trimmedName = name.trim();
  const cleanName = trimmedName.toLowerCase();
  const cleanedBarcode = normalizeProductBarcode(barcode);

  if (cleanedBarcode) {
    for (const volume of volumes) {
      const isbn = pickIsbn(volume.volumeInfo?.industryIdentifiers);
      if (isbn !== cleanedBarcode) continue;
      const title = volumeDisplayTitle(volume);
      if (
        trimmedName &&
        title &&
        !isMetadataTitleAligned(
          { title },
          [trimmedName],
          METADATA_TITLE_ALIGN_FLOOR,
        )
      ) {
        // ISBN hit for a different franchise than the shelf name — refuse
        // rather than ship a confident wrong cover (Naruto label + Boruto ISBN).
        return null;
      }
      return volume;
    }
    // Honest empty over a lone ISBN miss: barcode queries can return a
    // single wrong series (Naruto shelf → Boruto ISBN hit).
  }

  if (!cleanName) return null;

  const aligned = volumes.filter((volume) => {
    const title = volumeDisplayTitle(volume);
    if (!title) return false;
    return isMetadataTitleAligned(
      { title },
      [trimmedName],
      METADATA_TITLE_ALIGN_FLOOR,
    );
  });
  if (aligned.length === 0) return null;

  let best = aligned[0];
  let minDistance = Infinity;

  for (const volume of aligned) {
    const title = volumeDisplayTitle(volume).toLowerCase();
    const distance = editDistance(cleanName, title);
    if (distance < minDistance) {
      minDistance = distance;
      best = volume;
    }
  }

  return best || null;
}

export function createGoogleBooksResolver() {
  return async function fetchFromGoogleBooks(
    name: string,
    barcode?: string | null,
  ): Promise<MetadataResult | null> {
    const apiKey = readEnv("GOOGLE_BOOKS_API_KEY");
    const cleanedBarcode = normalizeProductBarcode(barcode);
    const query = cleanedBarcode
      ? `isbn:${cleanedBarcode}`
      : name.trim()
        ? `intitle:${name.trim()}`
        : "";

    if (!query) return null;

    try {
      const response = await httpGet<GoogleBooksResponse>(BASE_URL, {
        params: {
          q: query,
          maxResults: 8,
          ...(apiKey ? { key: apiKey } : {}),
        },
        timeout: 8000,
      });

      const items = response.data?.items;
      if (!Array.isArray(items) || items.length === 0) return null;

      const best = pickBestVolume(items, name, cleanedBarcode);
      if (!best) return null;

      return await mapVolumeToMetadata(best, cleanedBarcode);
    } catch (error) {
      if (isAxiosError(error) && error.response?.status === 429) {
        throw new Error(
          apiKey
            ? "Google Books API rate limit exceeded"
            : "Google Books API rate limit — add GOOGLE_BOOKS_API_KEY to .env",
        );
      }
      const message = error instanceof Error ? error.message : String(error);
      googleBooksLog.error(`Error fetching metadata for "${name}":`, message);
      return null;
    }
  };
}
