/**
 * Distinctive / catalog-label token helpers for title matching.
 */
import { distinctiveTitleTokens } from "@/core/enrich/titles/displayScore";
import { titleTokenPresentInSet } from "@/core/enrich/titles/tokenEquivalents";
import { parseRomanToken } from "@/core/enrich/titles/romanNumeral";

export function catalogMatchTokenSet(value: string): Set<string> {
  const tokens = new Set(distinctiveTitleTokens(value));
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

/**
 * Share of query distinctive tokens found in a catalog label (series name,
 * parenthetical segment, album title). Rewards embedded sub-series labels
 * without product-specific literals.
 */
export function distinctiveTokenCoverage(
  query: string,
  candidate: string,
): number {
  const queryTokens = distinctiveTitleTokens(query);
  if (queryTokens.length === 0) return 0;
  const candidateTokens = catalogMatchTokenSet(candidate);
  const matched = queryTokens.filter((token) =>
    titleTokenPresentInSet(token, candidateTokens),
  ).length;
  return matched / queryTokens.length;
}

/**
 * Similarity for ranking catalog labels (series search, album pick) when the
 * query is a short series stem inside a longer provider label.
 */
