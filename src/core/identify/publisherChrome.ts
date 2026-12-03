/**
 * Éditeur collé en tête ou en queue d'un titre de fiche (« Nintendo - Mario
 * Kart 8 », « … Red Mask Space Cowboys »). Les noms viennent de
 * `LISTING_PUBLISHER_SUFFIX_TERMS` (listingTerms) — un seul vocabulaire
 * d'éditeurs, partagé par l'affichage (`titleUtils`) et les requêtes de
 * recherche (`enrich/search/query`).
 */
import {
  joinTermAlternation,
  LISTING_PUBLISHER_SUFFIX_TERMS,
} from "@/core/identify/listingTerms";

const PUBLISHER_ALT = joinTermAlternation(LISTING_PUBLISHER_SUFFIX_TERMS);
const LEADING_PUBLISHER_RE = new RegExp(`^(?:${PUBLISHER_ALT})\\s+(.+)$`, "i");
const TRAILING_PUBLISHER_RE = new RegExp(
  `^(.+?)\\s+(?:${PUBLISHER_ALT})\\s*$`,
  "i",
);

/**
 * Strip a leading publisher when enough product identity remains.
 * Single short remainder ("Nintendo Land" → "Land") is kept intact.
 */
export function stripLeadingPublisherChrome(value: string): string {
  if (!PUBLISHER_ALT) return value;
  const match = value.match(LEADING_PUBLISHER_RE);
  if (!match?.[1]) return value;
  const rest = match[1].trim();
  const tokens = rest.split(/\s+/).filter(Boolean);
  // Keep "Atari 2600 …" intact so platform-prefix stripping can consume the
  // full platform phrase (publisher + model number).
  if (tokens[0] && /^\d{3,}$/.test(tokens[0])) return value;
  if (tokens.length >= 2) return rest;
  if (tokens.length === 1 && tokens[0]!.length >= 6) return rest;
  return value;
}

/**
 * Strip a trailing publisher when the stem still has ≥2 tokens.
 * "… Red Mask Space Cowboys" → drop studio tail without naming it.
 */
export function stripTrailingPublisherChrome(value: string): string {
  if (!PUBLISHER_ALT) return value;
  const match = value.match(TRAILING_PUBLISHER_RE);
  if (!match?.[1]) return value;
  const stem = match[1].trim();
  const tokens = stem.split(/\s+/).filter(Boolean);
  if (tokens.length >= 2) return stem;
  return value;
}
