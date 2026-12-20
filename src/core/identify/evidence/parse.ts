import { detectPlatformKey } from "@/core/identify/query";
import {
  cleanTitleForDisplay,
  getSequelIndicators,
  isListingDiscardable,
  isLotListing,
  normalizeForTokens,
} from "@/core/identify/titleUtils";
import { stripPlatformPhrasesForProductCompare } from "@/core/identify/productTitleMatch";
import { cleanSearchQuery } from "@/core/enrich/search/query";
import {
  isCanonicalProvider,
  isCatalogTitleAnchorProvider,
  isTrustedRetailerProvider,
  sourceWeightForProvider,
} from "@/core/catalog/evidence";
import { decodeHtmlEntities } from "@/lib/text/html";
import { editDistance } from "@/lib/text/editDistance";
import { GENERIC_TITLE_TOKENS } from "@/core/enrich/titles/identityNoise";

import { extractEditionFromText } from "./edition";
import { nameSameVolume } from "./volumeTitles";
import {
  barcodeSourceFactsFromFields,
  mergeBarcodeSourceFacts,
} from "./sourceFacts";
import type {
  ParsedProductName,
  ProductEvidence,
  SourceProduct,
} from "./types";

function normalizeTitleIdentity(
  name: string,
  stripListingNoise = true,
): string {
  const title = stripListingNoise ? cleanSearchQuery(name) || name : name;
  const normalized = normalizeForTokens(title)
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  // The platform is a separate compared fact (`platformKey`); a platform
  // phrase left inside a canonical title ("… (Wii)") is identity noise that
  // splits clusters of the same product. Keep the original when the title IS
  // the platform (console hardware SKUs).
  return stripPlatformPhrasesForProductCompare(normalized) || normalized;
}

function parseProductName(
  rawName: string,
  preserveDisplayTitle = false,
): ParsedProductName {
  const decoded = decodeHtmlEntities(rawName || "");
  const cleanName = cleanTitleForDisplay(decoded, {
    preservePlatformSuffix: preserveDisplayTitle,
    // Authoritative titles keep their edition words ("Gottlieb Pinball Classics"
    // stays intact instead of "Gottlieb Pinball" + a re-assembled "— Classics").
    preserveEditionTerms: preserveDisplayTitle,
  });
  const title = preserveDisplayTitle
    ? cleanName
    : cleanTitleForDisplay(cleanSearchQuery(cleanName) || cleanName);
  const normalizedTitle = normalizeTitleIdentity(
    title || cleanName,
    !preserveDisplayTitle,
  );
  const normalizedRaw = normalizeForTokens(cleanName);
  const tokens = new Set(normalizedTitle.split(/\s+/).filter(Boolean));
  const indicators = getSequelIndicators(normalizedTitle);
  // `cleanName` strips the platform suffix for marketplace listings (e.g.
  // "… - Xbox" → "…"), so fall back to the raw decoded name to keep the
  // platform signal — otherwise a game named after a movie loses its only
  // game-vs-movie discriminator and gets misclassified.
  const platformKey =
    detectPlatformKey(cleanName) || detectPlatformKey(decoded) || undefined;
  const region = normalizedRaw
    .match(/\b(pal|ntsc|usa|us|eur|eu|uk|jp|jpn|japan|fr|fra)\b/)?.[1]
    ?.toUpperCase();
  const year = cleanName.match(/\b(19|20)\d{2}\b/)?.[0];
  const edition = extractEditionFromText(normalizedRaw) || undefined;

  return {
    rawName,
    cleanName,
    title: title || cleanName,
    normalizedTitle,
    platformKey,
    region,
    edition,
    year,
    tokens,
    indicators,
  };
}

function indicatorsMatch(a: Set<string>, b: Set<string>): boolean {
  if (a.size !== b.size) return false;
  for (const indicator of a) {
    if (!b.has(indicator)) return false;
  }
  return true;
}

export function evidenceSimilarity(
  a: ProductEvidence,
  b: ProductEvidence,
): number {
  if (nameSameVolume(a, b)) return 1;
  if (!a.parsed.normalizedTitle || !b.parsed.normalizedTitle) return 0;
  if (!indicatorsMatch(a.parsed.indicators, b.parsed.indicators)) return 0;

  const aNorm = a.parsed.normalizedTitle;
  const bNorm = b.parsed.normalizedTitle;
  if (aNorm === bNorm) return 1;
  if (a.coverUrl && b.coverUrl && a.coverUrl === b.coverUrl) return 0.98;

  const platformConflict =
    a.parsed.platformKey &&
    b.parsed.platformKey &&
    a.parsed.platformKey !== b.parsed.platformKey;
  if (platformConflict && a.isCanonical && b.isCanonical) {
    return 0;
  }

  const dist = editDistance(aNorm, bNorm);
  const maxLen = Math.max(aNorm.length, bNorm.length);
  const levenshteinScore = maxLen > 0 ? 1 - dist / maxLen : 0;
  const containsScore =
    aNorm.includes(bNorm) || bNorm.includes(aNorm) ? 0.24 : 0;
  const intersection = [...a.parsed.tokens].filter(
    (token) => token.length > 3 && b.parsed.tokens.has(token),
  );
  const tokenScore =
    Math.min(0.36, intersection.length * 0.12) +
    (intersection.length >=
      Math.min(a.parsed.tokens.size, b.parsed.tokens.size) &&
    intersection.length > 0
      ? 0.12
      : 0);

  return Math.max(
    levenshteinScore,
    levenshteinScore + containsScore,
    tokenScore,
  );
}

export { GENERIC_TITLE_TOKENS };

function distinctiveExtraTokens(
  a: ProductEvidence,
  b: ProductEvidence,
): string[] {
  const aTokens = [...a.parsed.tokens].filter(
    (token) => token.length > 3 && !GENERIC_TITLE_TOKENS.has(token),
  );
  const bTokens = [...b.parsed.tokens].filter(
    (token) => token.length > 3 && !GENERIC_TITLE_TOKENS.has(token),
  );
  return [
    ...aTokens.filter((token) => !b.parsed.tokens.has(token)),
    ...bTokens.filter((token) => !a.parsed.tokens.has(token)),
  ];
}

export function areEvidenceSameProduct(
  a: ProductEvidence,
  b: ProductEvidence,
): boolean {
  if (nameSameVolume(a, b)) return true;
  const score = evidenceSimilarity(a, b);
  const extraTokens = distinctiveExtraTokens(a, b);
  const hasDistinctiveSubtitle =
    extraTokens.length > 0 &&
    a.parsed.tokens.size >= 2 &&
    b.parsed.tokens.size >= 2;

  if (
    hasDistinctiveSubtitle &&
    a.isCanonical === b.isCanonical &&
    score < 0.82
  ) {
    return false;
  }

  if (score >= 0.62) return true;

  const aFirstSig = [...a.parsed.tokens].find((token) => token.length > 3);
  const bFirstSig = [...b.parsed.tokens].find((token) => token.length > 3);
  return !!aFirstSig && aFirstSig === bFirstSig && score >= 0.36;
}

export function buildProductEvidence(
  providerName: string,
  product: SourceProduct,
  canonicalOverride?: boolean,
): ProductEvidence | null {
  const isTrustedRetailer =
    canonicalOverride == null && isTrustedRetailerProvider(providerName);
  const catalogTitleAnchor =
    canonicalOverride == null && isCatalogTitleAnchorProvider(providerName);
  const isCanonical =
    canonicalOverride === true ||
    (canonicalOverride == null &&
      isCanonicalProvider(providerName) &&
      !isTrustedRetailer &&
      !catalogTitleAnchor);
  // A marketplace lot ("… 1,2,3", "Lot de 3 jeux") sells several games at once;
  // it doesn't identify the scanned product and its name collapses to a bare
  // franchise, so drop it. Canonical databases never return lots.
  if (!isCanonical && isLotListing(product.name)) return null;
  const preserveDisplayTitle =
    isCanonical || isTrustedRetailer || catalogTitleAnchor;
  const parsedBase = parseProductName(product.name, preserveDisplayTitle);
  const parsed = product.platformKey
    ? { ...parsedBase, platformKey: product.platformKey }
    : parsedBase;
  if (!parsed.title || isListingDiscardable(parsed.cleanName)) return null;
  const priority = isCanonical
    ? product.isAlias
      ? 1
      : 2
    : isTrustedRetailer
      ? 1
      : 0;

  return {
    providerName,
    rawName: parsed.rawName,
    cleanName: parsed.cleanName,
    title: parsed.title,
    coverUrl: product.coverUrl || null,
    isCanonical,
    isTrustedRetailer,
    catalogTitleAnchor: catalogTitleAnchor || undefined,
    isAlias: !!product.isAlias,
    region: product.region || null,
    priority,
    sourceWeight: sourceWeightForProvider(providerName, !!product.isAlias),
    parsed,
    facts: mergeBarcodeSourceFacts(
      product.facts,
      barcodeSourceFactsFromFields({
        platformKey: parsed.platformKey ?? product.platformKey,
      }),
    ),
  };
}

export function uniqueClean(
  values: string[],
  options: { preservePlatformSuffix?: boolean } = {},
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    const cleaned = cleanTitleForDisplay(
      decodeHtmlEntities(value || ""),
      options,
    );
    const key = cleaned.toLowerCase().trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
  }
  return out;
}
