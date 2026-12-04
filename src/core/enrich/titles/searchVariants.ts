import {
  buildRomanNumeralTitleVariants,
  buildRomanRangeTitleVariants,
} from "@/core/enrich/titles/romanNumeral";
import {
  createGameEditionMatcher,
  GAME_EDITION_DEFINITIONS,
} from "@/core/identify/listingTerms";
import { isBundleTitle, splitBundleTitle } from "@/core/enrich/bundleTitle";
import { stripLegalMarkSymbols } from "@/core/enrich/search/query";
import { foldDiacritics } from "@/lib/text/fold";
import { escapeRegExp } from "@/lib/text/regex";

/** FR/EN edition label swaps from shared edition definitions (provider search retries). */
export function buildEditionPhraseEquivalentVariants(title: string): string[] {
  const trimmed = title.trim();
  if (!trimmed) return [];

  const variants = new Set<string>();
  const seen = new Set([trimmed.toLowerCase()]);
  const lower = trimmed.toLowerCase();

  for (const definition of GAME_EDITION_DEFINITIONS) {
    const terms = definition.terms.filter((term) => /\s/.test(term));
    if (terms.length < 2) continue;
    const orderedTerms = [...terms].sort((a, b) => b.length - a.length);
    for (const term of orderedTerms) {
      const pattern = new RegExp(escapeRegExp(term), "gi");
      if (!pattern.test(lower)) continue;

      for (const alt of orderedTerms) {
        if (alt.toLowerCase() === term.toLowerCase()) continue;
        const swapped = trimmed.replace(pattern, () => alt);
        const key = swapped.toLowerCase();
        if (key === trimmed.toLowerCase() || seen.has(key)) continue;
        if (isWeakMetadataSearchFragment(swapped)) continue;
        seen.add(key);
        variants.add(swapped);
      }
    }
  }

  return [...variants];
}

/** Inserts ":" before FR/EN subtitle preambles when packaging omits it. */
function buildSubtitleColonVariants(title: string): string[] {
  if (title.includes(":")) return [];
  const match = title.match(
    /^(.+?)\s+((?:The|Le|La|Les|En|À|Au|Aux|A)\s+.+)$/i,
  );
  if (!match) return [];
  const colon = `${match[1].trim()}: ${match[2].trim()}`;
  if (colon.toLowerCase() === title.trim().toLowerCase()) return [];
  return [colon, `${match[1].trim()} : ${match[2].trim()}`];
}

const LEADING_ARTICLE = /^(the|le|la|les|l'|a|an)$/i;
const CONNECTOR_WORD =
  /^(au|aux|de|du|des|en|a|of|the|in|on|for|et|and|sur|dans|chez|par|pour|with|versus|vs)$/i;

function normalizeConnectorToken(word: string): string {
  return foldDiacritics(word).toLowerCase();
}

function suffixHasConnectorPreposition(words: string[]): boolean {
  return words.some(
    (word, index) =>
      index > 0 && CONNECTOR_WORD.test(normalizeConnectorToken(word)),
  );
}

/**
 * Titles fused without ":" (common on FR packaging: "Franchise Subtitle words").
 * Yields franchise prefix and subtitle fragments for provider indexes.
 */
export function buildFranchisePrefixTitleVariants(title: string): string[] {
  const trimmed = title.trim();
  if (!trimmed || /[:–—-]/.test(trimmed)) return [];

  const words = trimmed.split(/\s+/);
  if (words.length < 4) return [];
  if (LEADING_ARTICLE.test(normalizeConnectorToken(words[0]))) return [];

  const variants = new Set<string>();
  const maxPrefix = Math.min(3, words.length - 2);

  for (let prefixLen = 2; prefixLen <= maxPrefix; prefixLen++) {
    const suffixWords = words.slice(prefixLen);
    if (suffixWords.length < 2) continue;
    if (CONNECTOR_WORD.test(normalizeConnectorToken(suffixWords[0]))) continue;
    if (!suffixHasConnectorPreposition(suffixWords)) continue;

    const prefix = words.slice(0, prefixLen).join(" ");
    const suffix = suffixWords.join(" ");
    variants.add(prefix);
    variants.add(suffix);
    variants.add(`${prefix}: ${suffix}`);
    variants.add(`${prefix} : ${suffix}`);
  }

  return [...variants].filter((v) => v.toLowerCase() !== trimmed.toLowerCase());
}

/**
 * Élision oubliée à la saisie : « de Arkham » → « d'Arkham », « du Empire » →
 * « de l'Empire ». Seulement devant une voyelle ou un h — « de la momie »
 * ne devient jamais « d'la momie ».
 */
function buildApostropheTitleVariants(title: string): string[] {
  const variants = [
    title.replace(/\bde\s+([aeiouyhàâäéèêëîïôöùûüÿæœ])/giu, "d'$1"),
    title.replace(/\b(d)u\s+([aeiouyhàâäéèêëîïôöùûüÿæœ])/giu, "$1e l'$2"),
  ];
  return variants.filter((value) => value !== title);
}

/** Splits and normalizes common title separators without franchise-specific rules. */
function hasNumeralRangeSeparator(title: string): boolean {
  // Both sides must be explicit numerals — not "2 - L'avénement" where L starts
  // a French subtitle but happens to be a roman glyph.
  return (
    /\b\d+\s*[-–—]\s*\d+\b/.test(title) ||
    /\b[IVXLCDM]{2,}\s*[-–—]\s*(?:[IVXLCDM]{2,}|\d+)\b/i.test(title) ||
    /\b[IVXLCDM]\s*[-–—]\s*[IVXLCDM]\b/i.test(title)
  );
}

const EDITION_ONLY_FRAGMENT = createGameEditionMatcher("i");

/** Standalone edition/subtitle fragments too generic for provider search. */
export function isWeakMetadataSearchFragment(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (!EDITION_ONLY_FRAGMENT.test(trimmed)) return false;

  const withoutEdition = trimmed
    .replace(EDITION_ONLY_FRAGMENT, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!withoutEdition) return true;

  return withoutEdition.split(/\s+/).filter(Boolean).length <= 1;
}

/** Normalizes bundle separators (&, and, /) for provider indexes. */
export function buildBundleTitleSearchVariants(title: string): string[] {
  if (!isBundleTitle(title)) return [];

  const parts = splitBundleTitle(title);
  if (parts.length < 2) return [];

  const variants = new Set<string>();
  variants.add(parts.join(" + "));
  variants.add(parts.join("/"));
  variants.add(parts.join(" and "));
  variants.add(`${parts.join(" + ")} Dual Pack`);
  variants.add(`${parts.join(" + ")} Bundle`);

  return [...variants].filter(
    (value) => value.toLowerCase() !== title.trim().toLowerCase(),
  );
}

export function buildSeparatorTitleVariants(title: string): string[] {
  const trimmed = title.trim();
  if (!trimmed) return [];

  const variants = new Set<string>();
  const rangeSeparator = hasNumeralRangeSeparator(trimmed);

  const subtitleSplit = trimmed.match(/^([^:–—-]+?)\s*([:\-–—])\s*(.+)$/);
  if (subtitleSplit && !(rangeSeparator && /^[-–—]$/.test(subtitleSplit[2]))) {
    const leading = subtitleSplit[1].trim();
    const trailing = subtitleSplit[3].trim();
    if (!isWeakMetadataSearchFragment(leading)) variants.add(leading);
    if (!isWeakMetadataSearchFragment(trailing)) variants.add(trailing);
  }

  for (const value of [
    trimmed.replace(/\s*:\s*/g, " : "),
    trimmed.replace(/\s*:\s*/g, ": "),
    trimmed.replace(/\s+[-–—]\s+/g, " - "),
    trimmed.replace(/\s+[-–—]\s+/g, ": "),
    ...(rangeSeparator ? [] : [trimmed.replace(/\s*[:\-–—]\s*/g, " ")]),
  ]) {
    if (value !== trimmed) variants.add(value);
  }

  return [...variants];
}

/** Accent-stripped form ("Pokémon" → "Pokemon") for accent-less provider indexes. */
function buildAccentInsensitiveVariants(title: string): string[] {
  const stripped = foldDiacritics(title);
  return stripped !== title ? [stripped] : [];
}

function splitCamelCaseWords(title: string): string | null {
  const split = title
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z])([A-Z][a-z])/g, "$1 $2")
    .replace(/\s+/g, " ")
    .trim();
  if (!split || !/\s/.test(split)) return null;
  if (split.toLowerCase() === title.trim().toLowerCase()) return null;
  return split;
}

/** Stylized fused titles ("BallXPitt") -> spaced forms providers actually index. */
export function buildCamelCaseTitleVariants(title: string): string[] {
  const trimmed = title.trim();
  if (
    !trimmed ||
    /\s/.test(trimmed) ||
    !/[a-z]/.test(trimmed) ||
    !/[A-Z]/.test(trimmed) ||
    trimmed.length < 4
  ) {
    return [];
  }

  const split = splitCamelCaseWords(trimmed);
  if (!split) return [];

  const variants = new Set<string>([split, split.replace(/\bX\b/g, "x")]);

  const withoutX = split
    .replace(/\s+[xX]\s+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (withoutX && withoutX.toLowerCase() !== split.toLowerCase()) {
    variants.add(withoutX);
  }

  return [...variants].filter(
    (value) => value.toLowerCase() !== trimmed.toLowerCase(),
  );
}

export function buildStructuralTitleSearchVariants(title: string): string[] {
  const trimmed = stripLegalMarkSymbols(title.trim()) || title.trim();
  if (!trimmed) return [];

  const seen = new Set<string>();
  const ordered: string[] = [];

  const push = (value: string) => {
    const candidate =
      stripLegalMarkSymbols(value.replace(/\s+/g, " ").trim()) ||
      value.replace(/\s+/g, " ").trim();
    if (!candidate || seen.has(candidate.toLowerCase())) return;
    if (isWeakMetadataSearchFragment(candidate)) return;
    seen.add(candidate.toLowerCase());
    ordered.push(candidate);
  };

  // Les transformations par-variante s'appliquent aussi au titre demandé
  // lui-même (forme « Sous-titre: »).
  for (const colon of buildSubtitleColonVariants(trimmed)) {
    push(colon);
  }
  for (const fused of buildFranchisePrefixTitleVariants(trimmed)) {
    push(fused);
  }

  for (const value of [
    ...buildCamelCaseTitleVariants(trimmed),
    ...buildRomanRangeTitleVariants(trimmed),
    ...buildRomanNumeralTitleVariants(trimmed),
    ...buildEditionPhraseEquivalentVariants(trimmed),
    ...buildAccentInsensitiveVariants(trimmed),
    ...buildApostropheTitleVariants(trimmed),
    ...buildSeparatorTitleVariants(trimmed),
    ...buildBundleTitleSearchVariants(trimmed),
  ]) {
    push(value);
    // Chaque variante existe aussi sans accents (indexes providers accent-less)
    // — générique, remplace les anciennes paires d'orthographe par-produit.
    for (const accentless of buildAccentInsensitiveVariants(value)) {
      push(accentless);
    }
    for (const colon of buildSubtitleColonVariants(value)) {
      push(colon);
    }
  }

  return ordered;
}
