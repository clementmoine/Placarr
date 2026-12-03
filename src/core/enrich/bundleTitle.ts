import { createSearchQueryCollector } from "@/core/enrich/search/query";
import { distinctiveTitleTokens as distinctiveTokens } from "@/core/enrich/titles/displayScore";
import { parseRomanToken } from "@/core/enrich/titles/romanNumeral";
import { shelfAlreadyInTitle } from "@/core/enrich/titles/shelfQualifiedTitle";
import { titleTokenPresentInSet } from "@/core/enrich/titles/tokenEquivalents";
import { searchableText } from "@/lib/text/fold";

/** Splits user bundle labels on +, &, "and", or /. */
const BUNDLE_PART_SEPARATOR = /\s*(?:\+|&|\band\b)\s*|\s*\/\s*/i;

function catalogMatchTokens(value: string): Set<string> {
  const tokens = new Set(distinctiveTokens(value));
  for (const match of value.matchAll(/\b(\d{1,2})\b/g)) {
    tokens.add(match[1]!);
  }
  for (const match of value.matchAll(/\b([IVXLCDM]{1,4})\b/gi)) {
    const roman = parseRomanToken(match[1]!);
    if (roman != null) tokens.add(String(roman));
    tokens.add(match[1]!.toLowerCase());
  }
  return tokens;
}

function partMatchTokens(part: string): string[] {
  const tokens = distinctiveTokens(part);
  const expanded = new Set(tokens);
  for (const token of tokens) {
    const roman = parseRomanToken(token);
    if (roman != null) expanded.add(String(roman));
  }
  for (const match of part.matchAll(/\b(\d{1,2})\b/g)) {
    expanded.add(match[1]!);
  }
  return [...expanded];
}

export function splitBundleTitle(name: string): string[] {
  const trimmed = name.trim();
  if (!trimmed) return [];
  const parts = trimmed
    .split(BUNDLE_PART_SEPARATOR)
    .map((part) => part.trim())
    .filter(Boolean);
  return parts.length >= 2 ? parts : [];
}

export function isBundleTitle(name: string): boolean {
  return splitBundleTitle(name).length >= 2;
}

/** @deprecated Prefer {@link isBundleTitle}. */
export function isBoardGameBundleTitle(name: string): boolean {
  return isBundleTitle(name);
}

/** True when a user bundle title like "A + B" is reflected in a catalog listing. */
export function bundleTitlePartsMatchCatalogTitle(
  requestedName: string,
  catalogTitle: string,
  extraTexts: string[] = [],
): boolean {
  const candidates = [catalogTitle, ...extraTexts]
    .map((value) => value.trim())
    .filter(Boolean);
  if (candidates.length === 0) return false;

  const parts = splitBundleTitle(requestedName);
  if (parts.length < 2) return false;

  const requestJunctions = bundleJunctions(parts);
  return candidates.some((candidate) => {
    const titleTokenSet = catalogMatchTokens(candidate);
    // Même jonction des deux côtés (« Mario & Sonic », « Mario and Sonic ») :
    // le séparateur appartient au titre, ce n'est pas un lot. Chaque partie
    // doit alors être là en entier — sinon « … d'Hiver » prendrait le jeu
    // d'été dont il ne manque qu'un mot.
    const sharedJunction = [
      ...bundleJunctions(splitBundleTitle(candidate)),
    ].some((junction) => requestJunctions.has(junction));
    return parts.every((part) =>
      sharedJunction
        ? bundlePartFullyInCatalog(part, titleTokenSet)
        : bundlePartMatchesCatalog(part, titleTokenSet),
    );
  });
}

/** « dernier mot | premier mot » autour de chaque séparateur. */
function bundleJunctions(parts: string[]): Set<string> {
  const junctions = new Set<string>();
  for (let index = 0; index + 1 < parts.length; index++) {
    const left = searchableText(parts[index]!).split(" ").at(-1);
    const right = searchableText(parts[index + 1]!).split(" ")[0];
    if (left && right) junctions.add(`${left}|${right}`);
  }
  return junctions;
}

function bundlePartFullyInCatalog(
  part: string,
  titleTokenSet: Set<string>,
): boolean {
  return distinctiveTokens(part).every((token) => {
    if (titleTokenPresentInSet(token, titleTokenSet)) return true;
    const roman = parseRomanToken(token);
    return roman != null && titleTokenSet.has(String(roman));
  });
}

function bundlePartMatchesCatalog(
  part: string,
  titleTokenSet: Set<string>,
): boolean {
  const partTokens = partMatchTokens(part);
  if (partTokens.length === 0) return true;

  const hits = partTokens.filter((token) =>
    titleTokenPresentInSet(token, titleTokenSet),
  );
  if (hits.length === 0) return false;
  if (partTokens.length <= 2) {
    return hits.length === partTokens.length;
  }
  return hits.length >= 2 || hits.length / partTokens.length >= 0.5;
}

function bundleSearchQueries(
  name: string,
  shelfName?: string | null,
  platformLabel?: string | null,
): string[] {
  const parts = splitBundleTitle(name);
  if (parts.length < 2) {
    const shelf = shelfName?.trim();
    if (!shelf || shelfAlreadyInTitle(shelf, name)) return [];
    return [`${shelf} ${name.trim()}`];
  }

  const joinedSpace = parts.join(" ");
  const joinedPlus = parts.join(" + ");
  const joinedSlash = parts.join("/");
  const queries = [joinedSpace, joinedPlus, joinedSlash];

  const platform = platformLabel?.trim();
  if (platform) {
    queries.push(
      `${joinedPlus} Dual Pack`,
      `Pack : ${joinedPlus} / ${platform}`,
      `${joinedPlus} / ${platform}`,
    );
  }

  const shelf = shelfName?.trim();
  if (shelf && !shelfAlreadyInTitle(shelf, name)) {
    queries.push(
      `${shelf} ${name.trim()}`,
      `${shelf} ${joinedSpace}`,
      `${shelf} ${joinedPlus}`,
      `${shelf} ${joinedSlash}`,
      shelf,
    );
  }

  return queries;
}

/**
 * Ordered search queries for bundle titles whose catalog listing uses a
 * different shape (e.g. "A/B" or "Pack : A + B / platform").
 */
export function buildBundleMetadataSearchQueries(
  name: string,
  shelfName?: string | null,
  platformLabel?: string | null,
): string[] {
  const trimmed = name.trim();
  if (!trimmed) return [];

  const { push, queries: ordered } = createSearchQueryCollector();

  if (isBundleTitle(trimmed)) {
    for (const query of bundleSearchQueries(
      trimmed,
      shelfName,
      platformLabel,
    )) {
      push(query);
    }
  } else if (shelfName?.trim()) {
    for (const query of bundleSearchQueries(
      trimmed,
      shelfName,
      platformLabel,
    )) {
      push(query);
    }
  }

  return ordered;
}
