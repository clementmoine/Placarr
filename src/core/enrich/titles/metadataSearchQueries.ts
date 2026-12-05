/** Requêtes sans doublon (casse et accents ignorés), marques déposées et fragments faibles écartés. */
function metadataQueryCollector(): {
  push(value: string): void;
  queries: string[];
} {
  const seen = new Set<string>();
  const queries: string[] = [];
  const push = (value: string) => {
    const collapsed = value.replace(/\s+/g, " ").trim();
    const candidate = stripLegalMarkSymbols(collapsed) || collapsed;
    if (!candidate) return;
    if (isWeakMetadataSearchFragment(candidate)) return;
    const key = foldDiacritics(candidate).toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    queries.push(candidate);
  };
  return { push, queries };
}

/**
 * Metadata provider search queries and fallback name lists.
 */
import {
  inferTextLanguage,
  preferredLanguage,
  regionRank,
} from "@/core/locale/preference";
import {
  cleanSearchQuery,
  stripLegalMarkSymbols,
} from "@/core/enrich/search/query";
import {
  buildStructuralTitleSearchVariants,
  isWeakMetadataSearchFragment,
} from "@/core/enrich/titles/searchVariants";
import { stripTitleIntentYear } from "@/core/enrich/titles/intentYear";
import { buildBundleMetadataSearchQueries } from "@/core/enrich/bundleTitle";
import { resolveGameMetadataPlatform } from "@/core/enrich/platform";
import { extractBaseTitleVariant } from "@/core/enrich/titles/gameEditionVariant";
import { metadataTitleSimilarity } from "@/core/enrich/titles/titleSimilarity";
import { stripStatementOfResponsibility } from "@/core/enrich/titles/normalize";
import { foldDiacritics } from "@/lib/text/fold";
import type { MetadataResult } from "@/types/metadataProvider";

/**
 * Clé d'un nom de repli : un nom qui ne diffère d'un autre que par la casse
 * ou ses accents (« Géant » / « Geant ») est la même recherche — un essai de
 * plus par source, souvent un rendu navigateur de 5 à 7 s, pour rien.
 */
function fallbackNameKey(value: string): string {
  return foldDiacritics(cleanSearchQuery(value)).toLowerCase();
}

export function namesFromMetadataSource(source: MetadataResult): string[] {
  const regional = (source.regionalTitles || [])
    .slice()
    .sort((a, b) => regionRank(a.region) - regionRank(b.region))
    .map((entry) => entry.text);
  return [...regional, source.title, ...(source.aliases || [])]
    .filter((value): value is string => Boolean(value?.trim()))
    .map((value) => value.trim());
}

export function collectCanonicalFallbackNames(
  requestedName: string,
  sources: Array<MetadataResult | null | undefined>,
): string[] {
  const requestedKey = fallbackNameKey(requestedName);

  return Array.from(
    new Set(
      [
        ...buildRequestedTitleFallbackVariants(requestedName),
        ...sources.flatMap((source) =>
          source ? namesFromMetadataSource(source) : [],
        ),
      ]
        .filter((value): value is string => Boolean(value?.trim()))
        .filter((value) => fallbackNameKey(value) !== requestedKey),
    ),
  );
}

/**
 * Région la mieux classée sous laquelle une source situe chaque nom
 * (`regionalTitles`), par clé de recherche.
 */
export function attestedNameRegions(
  sources: Array<MetadataResult | null | undefined>,
): Map<string, number> {
  const ranks = new Map<string, number>();
  for (const source of sources) {
    for (const entry of source?.regionalTitles ?? []) {
      const key = fallbackNameKey(entry.text ?? "");
      if (!key) continue;
      const rank = regionRank(entry.region);
      ranks.set(key, Math.min(rank, ranks.get(key) ?? rank));
    }
  }
  return ranks;
}

export function orderFallbackNamesForLocale(
  requestedName: string,
  names: string[],
  attestedRegions: ReadonlyMap<string, number> = new Map(),
): string[] {
  const seen = new Set<string>();
  const unique: string[] = [];

  for (const value of names) {
    // Une notice « titre / auteur / éditeur » se cherche par son titre.
    const trimmed = stripStatementOfResponsibility(value.replace(/\s+/g, " "));
    if (!trimmed) continue;
    const key = fallbackNameKey(trimmed);
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(trimmed);
  }

  // Région préférée attestée par une source d'abord, puis langue préférée
  // devinée du texte (ordre configuré, pas de langue codée en dur). Un nom
  // qu'une source situe ailleurs n'est pas repêché par la devinette : le
  // « de » d'un titre roumain ne le rend pas français.
  const preferred = preferredLanguage();
  const tier = (value: string): number => {
    const rank = attestedRegions.get(fallbackNameKey(value));
    if (rank !== undefined) return rank === 0 ? 0 : 2;
    return inferTextLanguage(value) === preferred ? 1 : 2;
  };
  return unique.slice().sort((a, b) => {
    const aTier = tier(a);
    const bTier = tier(b);
    if (aTier !== bTier) return aTier - bTier;

    const aScore = metadataTitleSimilarity(requestedName, a);
    const bScore = metadataTitleSimilarity(requestedName, b);
    if (aScore !== bScore) return bScore - aScore;

    return a.length - b.length;
  });
}

export function buildGameMetadataFallbackNames(
  requestedName: string,
  barcodeAlternateNames: string[],
  sources: Array<MetadataResult | null | undefined>,
  extraNames: string[] = [],
): string[] {
  // Title-derived and provider-canonical names are more reliable than noisy
  // marketplace barcode listings (e.g. "... Nintendo Wii FR PAL TBE Complet
  // Testé"). Order them first so high-value retries — including the base title
  // produced by buildRequestedTitleFallbackVariants — survive the per-provider
  // fallback `limit` instead of being crowded out by listing chatter.
  const canonical = orderFallbackNamesForLocale(
    requestedName,
    [...collectCanonicalFallbackNames(requestedName, sources), ...extraNames],
    attestedNameRegions(sources),
  );
  const barcode = orderFallbackNamesForLocale(
    requestedName,
    barcodeAlternateNames,
  );

  // Le nom demandé est cherché de toute façon : pas une seconde fois sous la
  // graphie d'une annonce (« SUPER PICSOU GEANT 179 »).
  const seen = new Set<string>([fallbackNameKey(requestedName)]);
  const ordered: string[] = [];
  for (const name of [...canonical, ...barcode]) {
    const key = fallbackNameKey(name);
    if (seen.has(key)) continue;
    seen.add(key);
    ordered.push(name);
  }
  return ordered;
}

export function buildRequestedTitleFallbackVariants(
  requestedName: string,
): string[] {
  const variants = buildStructuralTitleSearchVariants(requestedName);

  const baseTitle = extractBaseTitleVariant(requestedName);
  if (baseTitle) variants.push(baseTitle);

  return variants;
}

/** Names used to accept provider hits against a requested shelf title. */
export function buildMetadataAlignmentNames(
  name: string,
  barcodeAlternateNames: string[] = [],
): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];
  const withoutYear = stripTitleIntentYear(name);
  for (const candidate of [
    name,
    withoutYear !== name ? withoutYear : null,
    ...buildRequestedTitleFallbackVariants(name),
    ...(withoutYear !== name
      ? buildRequestedTitleFallbackVariants(withoutYear)
      : []),
    extractBaseTitleVariant(name),
    extractBaseTitleVariant(withoutYear),
    ...barcodeAlternateNames,
  ]) {
    const value = candidate?.trim();
    if (!value) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    ordered.push(value);
  }
  return ordered;
}

/** Initial provider lookup queries for a game title (variants + optional platform). */
export function buildGameMetadataSearchQueries(
  name: string,
  platform?: string | null,
  shelfName?: string | null,
): string[] {
  const trimmed = stripLegalMarkSymbols(name.trim()) || name.trim();
  if (!trimmed) return [];

  // Parenthetical years are shelf disambiguators, not catalog title tokens.
  const searchBase = stripTitleIntentYear(trimmed) || trimmed;

  const resolvedPlatform = resolveGameMetadataPlatform(
    platform,
    shelfName,
    "games",
  );
  const { push, queries } = metadataQueryCollector();

  push(searchBase);
  for (const variant of buildStructuralTitleSearchVariants(searchBase)) {
    push(variant);
  }
  for (const query of buildBundleMetadataSearchQueries(
    searchBase,
    shelfName,
    resolvedPlatform ?? undefined,
  )) {
    push(query);
  }
  if (resolvedPlatform) {
    push(`${searchBase} ${resolvedPlatform}`);
    for (const variant of buildStructuralTitleSearchVariants(searchBase).slice(
      0,
      4,
    )) {
      push(`${variant} ${resolvedPlatform}`);
    }
  }

  return queries;
}

/**
 * Hardware lookup queries — structural title variants only (no game platform
 * suffix bag). Console names already carry the platform identity.
 */
export function buildHardwareMetadataSearchQueries(name: string): string[] {
  const trimmed = stripLegalMarkSymbols(name.trim()) || name.trim();
  if (!trimmed) return [];

  const searchBase = stripTitleIntentYear(trimmed) || trimmed;

  const { push, queries } = metadataQueryCollector();

  push(searchBase);
  for (const variant of buildStructuralTitleSearchVariants(searchBase)) {
    push(variant);
  }
  const baseVariant = extractBaseTitleVariant(searchBase);
  if (baseVariant) push(baseVariant);

  return queries;
}
