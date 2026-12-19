import { stripLegalMarkSymbols } from "@/lib/text/fold";
import { IDENTITY_FUNCTION_WORDS } from "@/core/enrich/titles/identityNoise";
import { normalizeForTokens } from "@/core/enrich/titles/normalize";
import { stripSellerListingChrome } from "@/core/identify/listingChrome";
import {
  createTermMatcher,
  LISTING_CONDITION_TERMS,
  LISTING_FILM_CONTENT_TERMS,
  LISTING_LABELLED_FORMAT_DEFINITIONS,
  LISTING_NOISE_TERMS,
  LISTING_PUBLISHER_BRAND_TOKENS,
  LISTING_REGION_TERMS,
} from "@/core/identify/listingTerms";
import { VIDEO_GAME_PLATFORM_DISTINCT_TERMS } from "@/core/identify/platforms/platformList";
import {
  stripLeadingPublisherChrome,
  stripTrailingPublisherChrome,
} from "@/core/identify/publisherChrome";
import { createTtlCache } from "@/lib/cache";

export { stripLegalMarkSymbols } from "@/lib/text/fold";

/*
 * `cleanSearchQuery` ne tient aucune liste de mots à elle : chaque bruit vient
 * d'un vocabulaire déclaré ailleurs, partagé avec le reste du cœur.
 *
 * - sources et enseignes : noms déclarés par les providers (id, libellé,
 *   alias), injectés par le catalogue — voir `registerSearchSourceNames` ;
 * - plateformes : registre `identify/platforms` ;
 * - supports, régions / langues, états, bruit de fiche : `identify/listingTerms` ;
 * - éditeurs : `identify/publisherChrome` (même règle que l'affichage) ;
 * - chrome vendeur (« jeu vidéo », notice, génération…) : `identify/listingChrome`.
 */

const SOURCE_NAMES = new Set<string>();
let sourceTailRe: RegExp | null = null;

/**
 * Noms sous lesquels une source se signe dans un titre de page (« … - eBay »,
 * « … | PriceCharting »). Le catalogue les déclare au chargement du registre :
 * ce module, importé par les providers eux-mêmes, ne peut pas importer le
 * registre sans cycle.
 */
export function registerSearchSourceNames(names: Iterable<string>): void {
  let changed = false;
  for (const raw of names) {
    const name = raw?.trim().toLowerCase();
    if (!name || SOURCE_NAMES.has(name)) continue;
    SOURCE_NAMES.add(name);
    changed = true;
  }
  if (!changed) return;
  cleanedQueries.clear();
  // Bornes lettre/chiffre : « TestShop.fr » signe encore, « Testshops » non.
  const alternation = createTermMatcher([...SOURCE_NAMES], "iu").source;
  sourceTailRe = new RegExp(`\\s*[-–—|]\\s*.*?${alternation}.*$`, "iu");
}

/** Supports physiques étiquetés (DVD, Blu-ray, VHS, LaserDisc). */
const FORMAT_RE = createTermMatcher(
  LISTING_LABELLED_FORMAT_DEFINITIONS.map((format) => format.term),
  "giu",
);
const PUBLISHER_BRAND_RE = createTermMatcher(
  LISTING_PUBLISHER_BRAND_TOKENS,
  "giu",
);
const PLATFORM_RE = createTermMatcher(
  VIDEO_GAME_PLATFORM_DISTINCT_TERMS,
  "giu",
);

/**
 * Bruit de fin de fiche épluché un terme à la fois. Les codes de région /
 * langue sont les atomes courts (≤ 4 lettres) hors mots-outils : « de » ou
 * « en » finissent des titres, et un mot plein (« Japan », « Version ») aussi.
 */
const TRAILING_LISTING_TERMS = [
  ...LISTING_REGION_TERMS.filter(
    (term) => term.length <= 4 && !IDENTITY_FUNCTION_WORDS.has(term),
  ),
  ...LISTING_CONDITION_TERMS,
  ...LISTING_FILM_CONTENT_TERMS,
  ...LISTING_NOISE_TERMS,
];
const TRAILING_LISTING_RE = new RegExp(
  `[\\s,/+:|–—-]*(?:${createTermMatcher(TRAILING_LISTING_TERMS, "iu").source})[\\s,/+:|–—-]*$`,
  "iu",
);

function hasIdentityToken(value: string): boolean {
  return normalizeForTokens(value)
    .split(/[^a-z0-9]+/)
    .some((token) => token && !IDENTITY_FUNCTION_WORDS.has(token));
}

/**
 * Retire les plateformes. Un titre qui n'est qu'une plateforme est une console
 * (« Nintendo 64 ») : on garde son modèle, sans la marque du fabricant, pour
 * qu'il se compare à « Nintendo 64 System » comme à « 64 System ».
 */
function stripPlatforms(value: string): string {
  const withoutPlatform = value.replace(PLATFORM_RE, "");
  if (hasIdentityToken(withoutPlatform)) return withoutPlatform;
  const model = value.replace(PUBLISHER_BRAND_RE, "");
  return hasIdentityToken(model) ? model : value;
}

/** Retire la traîne de bruit tant qu'il reste un mot qui porte l'identité. */
function peelTrailingListingNoise(value: string): string {
  let current = value;
  for (;;) {
    const next = current.replace(TRAILING_LISTING_RE, "");
    if (next === current || !hasIdentityToken(next)) return current;
    current = next;
  }
}

/**
 * Requêtes déjà nettoyées. Le nettoyage ne dépend que du texte et des noms de
 * sources enregistrés (le cache est vidé quand la liste change) ; il est relu
 * pour chaque annonce de chaque objet à chaque calcul de prix d'étagère.
 */
const cleanedQueries = createTtlCache<string>({
  ttlMs: 60 * 60_000,
  max: 50_000,
});

export function cleanSearchQuery(name: string): string {
  const hit = cleanedQueries.get(name);
  if (hit !== undefined) return hit;
  const cleaned = cleanSearchQueryUncached(name);
  cleanedQueries.set(name, cleaned);
  return cleaned;
}

function cleanSearchQueryUncached(name: string): string {
  let cleaned = stripLegalMarkSymbols(name);
  cleaned = cleaned.replace(/\b\d{12,13}\b/g, "");
  cleaned = stripLeadingPublisherChrome(cleaned.trim());
  if (sourceTailRe) cleaned = cleaned.replace(sourceTailRe, "");
  cleaned = stripPlatforms(cleaned);
  cleaned = cleaned.replace(FORMAT_RE, "");
  cleaned = stripSellerListingChrome(cleaned);
  // Article laissé seul par « …, le jeu vidéo » (classe grammaticale close).
  cleaned = cleaned.replace(/[,\s]+\b(le|la|les)\s*$/gi, "");
  cleaned = peelTrailingListingNoise(cleaned.trim());
  cleaned = stripTrailingPublisherChrome(cleaned.trim());
  // Keep bracketed volume markers ([No 120], [n°36]) — ChasseAuxLivres etc.
  // encode the issue there. Drop other bracket noise (editions, SKUs).
  cleaned = cleaned.replace(/\[([^\]]*)\]/g, (_match, inner: string) => {
    if (
      /\b(?:no\.?|n[°º]?|num(?:[eé]ro)?|vol(?:ume)?|tome|#)\s*\d+/i.test(inner)
    ) {
      return ` ${inner} `;
    }
    return " ";
  });
  cleaned = cleaned.replace(/\([^)]*\)/g, "");
  cleaned = cleaned.replace(/\s*[-–—:|]+\s*$/g, "");
  cleaned = cleaned.replace(/^\s*[-–—:|]+\s*/g, "");
  cleaned = cleaned.replace(/\s+/g, " ");
  return cleaned.trim();
}

/**
 * Clé de doublon d'une requête : casse ignorée, et le deux-points d'un
 * sous-titre aussi (« Halo 3: ODST » = « Halo 3 : ODST » = « Halo 3 ODST »).
 * Les autres signes restent : les variantes « A + B » / « A/B » d'un lot sont
 * voulues, et certains sites ne replient ni accents ni apostrophes.
 */
function searchQueryDedupKey(query: string): string {
  return query
    .toLowerCase()
    .replace(/\s*:\s*/g, " ")
    .trim();
}

/**
 * Requêtes dans l'ordre, espaces regroupés, sans doublon (casse et
 * deux-points ignorés) ni vide, au plus `limit`. Pour les listes déjà propres ; le collecteur
 * ci-dessous nettoie en plus les marques déposées.
 */
export function uniqueSearchQueries(
  queryOrQueries: string | readonly string[],
  limit = Number.POSITIVE_INFINITY,
): string[] {
  const queries =
    typeof queryOrQueries === "string" ? [queryOrQueries] : queryOrQueries;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of queries) {
    if (out.length >= limit) break;
    const query = raw.replace(/\s+/g, " ").trim();
    const key = searchQueryDedupKey(query);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(query);
  }
  return out;
}

/**
 * Liste ordonnée de requêtes de recherche sans doublon : espaces regroupés,
 * marques déposées retirées, doublons repérés sur la forme nettoyée.
 */
export function createSearchQueryCollector(): {
  push(value: string): void;
  queries: string[];
} {
  const seen = new Set<string>();
  const queries: string[] = [];
  return {
    push(value: string) {
      const collapsed = value.replace(/\s+/g, " ").trim();
      const candidate = stripLegalMarkSymbols(collapsed) || collapsed;
      if (!candidate) return;
      const key = searchQueryDedupKey(cleanSearchQuery(candidate));
      if (seen.has(key)) return;
      seen.add(key);
      queries.push(candidate);
    },
    queries,
  };
}
