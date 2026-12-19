import { editDistance } from "@/lib/text/editDistance";

import { cleanSearchQuery } from "@/core/enrich/search/query";
import { moveTrailingSortArticleToFront } from "@/core/enrich/titles/sort";
import {
  createVideoGamePlatformMatcher,
  VIDEO_GAME_PLATFORM_TERMS,
} from "@/core/identify/platforms/platformList";
import {
  GAME_EDITION_TERMS,
  LISTING_CALENDAR_MONTH_TERMS,
  LISTING_CONDITION_TERMS,
  LISTING_EDITION_PACKAGING_EXTRA_TERMS,
  LISTING_FORMAT_TERMS,
  LISTING_NOISE_TERMS,
  LISTING_NON_GAME_MEDIA_TERMS,
  LISTING_PUBLISHER_SUFFIX_TERMS,
  LISTING_REGION_TERMS,
  containsGameOfTheYearEdition,
  joinTermAlternation,
} from "@/core/identify/listingTerms";
import {
  stripLeadingPublisherChrome,
  stripTrailingPublisherChrome,
} from "@/core/identify/publisherChrome";
import { isListingMetadataSegment } from "@/core/identify/listingMetadata";
import { isLotListing } from "@/core/identify/listingLot";
import {
  CATALOG_SKU_RE,
  ERA_ADJECTIVE_TERMS,
  LEADING_AGE_ADJECTIVE_RE,
  LEADING_PACK_RE,
  MARKETING_STICKER_RE,
  MEDIA_CATEGORY_LEADING_RE,
  stripSellerListingChrome,
} from "@/core/identify/listingChrome";
import {
  BOARDGAME_CATEGORY_CHROME_RE,
  CONTROLLER_RE,
  listingLooksLikeGameAccessory,
  listingLooksLikeNonBookProduct,
} from "@/core/identify/listingMerch";
import {
  foldHardwareCapacityUnitsInTitle,
  IDENTITY_FUNCTION_WORDS,
  IDENTITY_MEDIA_CATEGORY_TOKENS,
  IDENTITY_PLATFORM_NOISE_TOKENS,
  IDENTITY_VOLUME_STOP_WORDS,
} from "@/core/enrich/titles/identityNoise";
import {
  explicitVolumeNumbers,
  volumeNumberFromPriceListing,
  volumeNumberFromTitle,
} from "@/core/enrich/titles/volumeNumber";
import { normalizeForTokens } from "@/core/enrich/titles/normalize";
import { parseRomanToken } from "@/core/enrich/titles/romanNumeral";
import { englishNumberWordToDigits } from "@/core/enrich/titles/numberWords";
import { priceListingSharesItemIdentity } from "@/core/commerce/retailer/titleMatch";
import { foldDiacritics, normalizeApostrophes } from "@/lib/text/fold";
import { escapeRegExp } from "@/lib/text/regex";

export { moveTrailingSortArticleToFront } from "@/core/enrich/titles/sort";
export { normalizeForTokens } from "@/core/enrich/titles/normalize";
export { isListingDiscardable } from "@/core/identify/listingDiscard";
export { isLotListing } from "@/core/identify/listingLot";
export {
  listingAddsUnrequestedControllerAccessory,
  listingAddsUnrequestedConsoleSystem,
  listingLooksLikeGameAccessory,
  listingLooksLikeMerchAccessory,
  listingLooksLikeNonBookProduct,
} from "@/core/identify/listingMerch";

export function getSequelIndicators(normStr: string): Set<string> {
  const tokens = normStr.split(/[^a-z0-9]+/).filter(Boolean);
  const indicators = new Set<string>();
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!;
    const next = tokens[i + 1];
    const gluedSuffix = token.match(/^(\d+)(bis|ter|quater)$/i);
    if (gluedSuffix) {
      indicators.add(
        `${Number.parseInt(gluedSuffix[1]!, 10)}${gluedSuffix[2]!.toLowerCase()}`,
      );
      continue;
    }
    if (/^\d+$/.test(token)) {
      const num = Number.parseInt(token, 10);
      if (num >= 1900 && num <= 2099) {
        continue;
      }
      if (next && /^(bis|ter|quater)$/i.test(next)) {
        indicators.add(`${num}${next.toLowerCase()}`);
        i++;
        continue;
      }
      indicators.add(String(num));
      continue;
    }
    const roman = parseRomanToken(token);
    if (roman != null && roman >= 1 && roman <= 99) {
      indicators.add(String(roman));
    } else {
      const fromWord = englishNumberWordToDigits(token);
      if (fromWord) indicators.add(fromWord);
    }
  }
  return indicators;
}

function stripEdgePunctuation(value: string): string {
  let cleaned = value
    .replace(/^[\s+\-,.:;()/[\]\\]+/, "")
    // Keep a balancing trailing ")" for platform parentheticals
    // ("… (Atari 2600)" / "… (Game & Watch)").
    .replace(/[\s+\-,.:;(/[\]\\]+$/, "");
  while (cleaned.endsWith(")")) {
    const opens = (cleaned.match(/\(/g) || []).length;
    const closes = (cleaned.match(/\)/g) || []).length;
    if (opens >= closes) break;
    cleaned = cleaned.slice(0, -1);
  }
  return cleaned.trim();
}

/** True when the whole phrase is a known platform label ("Game & Watch"). */
function isKnownPlatformPhrase(value: string): boolean {
  const normalized = foldDiacritics(value)
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!normalized) return false;
  return VIDEO_GAME_PLATFORM_TERMS.some((term) => {
    const termNorm = foldDiacritics(term)
      .toLowerCase()
      .replace(/&/g, " and ")
      .replace(/[^a-z0-9]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    return termNorm === normalized;
  });
}

const SUFFIX_PATTERNS = Array.from(
  new Set([
    ...VIDEO_GAME_PLATFORM_TERMS,
    ...LISTING_FORMAT_TERMS,
    ...LISTING_CONDITION_TERMS,
    ...LISTING_NOISE_TERMS,
    ...LISTING_PUBLISHER_SUFFIX_TERMS,
    ...GAME_EDITION_TERMS,
    ...LISTING_EDITION_PACKAGING_EXTRA_TERMS,
    ...LISTING_REGION_TERMS,
    ...ERA_ADJECTIVE_TERMS,
  ]),
);

const PLATFORM_SUFFIX_PATTERNS = new Set<string>(VIDEO_GAME_PLATFORM_TERMS);
const EDITION_SUFFIX_PATTERNS = new Set<string>([
  ...GAME_EDITION_TERMS,
  ...LISTING_EDITION_PACKAGING_EXTRA_TERMS,
]);

// Noise terms valid as leading prefixes but meaningful as a trailing title
// word ("… The Arcade Game"). Short function-word connectors (pour/for) stay
// stripable as suffixes.
const SUFFIX_EXCLUDED_NOISE = new Set<string>(
  LISTING_NOISE_TERMS.filter((term) => {
    if (/\s/.test(term) || term.length > 4) return false;
    return !IDENTITY_FUNCTION_WORDS.has(term);
  }),
);

function stripListingMetadataSegments(value: string): string {
  const parts = value
    .split(/\s*[-–—|]+\s*/)
    .map((part) => part.trim())
    .filter(Boolean);

  if (parts.length <= 1) return value;

  let start = 0;
  let end = parts.length;

  while (start < end && isListingMetadataSegment(parts[start]!)) start += 1;
  while (end > start && isListingMetadataSegment(parts[end - 1]!)) end -= 1;

  const kept = parts.slice(start, end);
  return kept.length > 0 ? kept.join(" - ") : value;
}

const PLATFORM_PHRASE_ALT = joinTermAlternation(VIDEO_GAME_PLATFORM_TERMS);
const LEADING_JEU_PLATFORM_RE = PLATFORM_PHRASE_ALT
  ? new RegExp(
      `^(?:jeux?\\s+(?:video\\s+)?(?:${PLATFORM_PHRASE_ALT})|jeux?\\s+console)\\b\\s*`,
      "i",
    )
  : /$a/;
const TRAILING_CONNECTOR_ALT = [...IDENTITY_FUNCTION_WORDS]
  .filter((word) => (LISTING_NOISE_TERMS as readonly string[]).includes(word))
  .sort((a, b) => b.length - a.length)
  .map(escapeRegExp)
  .join("|");
const TRAILING_FORMAT_CARRIER_ALT = joinTermAlternation(
  LISTING_NON_GAME_MEDIA_TERMS.filter((term) => !/\s/.test(term)),
);
const SHORT_REGION_ALT = joinTermAlternation(
  LISTING_REGION_TERMS.filter((term) => !/\s/.test(term) && term.length <= 3),
);
function stripListingChromeNoise(value: string): string {
  let cleaned = value;
  let prev = "";
  // Publisher / category chrome can be stacked on either side — peel until stable.
  while (cleaned !== prev) {
    prev = cleaned;
    cleaned = cleaned
      .replace(
        new RegExp(
          `^(?:${BOARDGAME_CATEGORY_CHROME_RE.source})\\s*[-–—:|]?\\s*`,
          "i",
        ),
        "",
      )
      .replace(
        new RegExp(`(?:\\s+(?:${BOARDGAME_CATEGORY_CHROME_RE.source}))+$`, "i"),
        "",
      )
      .replace(LEADING_AGE_ADJECTIVE_RE, "")
      .trim();
    cleaned = stripLeadingPublisherChrome(cleaned);
    cleaned = stripTrailingPublisherChrome(cleaned);
  }

  cleaned = cleaned
    .replace(
      SHORT_REGION_ALT
        ? new RegExp(`\\s+\\b(?:${SHORT_REGION_ALT})\\b\\s*$`, "i")
        : /$a/,
      "",
    )
    // Completeness + connector + platform (complet required — avoids
    // "pour PC" mid-title wiping Ghost Recon / Xbox consensus).
    .replace(
      new RegExp(
        `\\s+\\b(?:complet|complete)\\s+(?:sur|pour|for)\\s+(?:nintendo\\s+)?(?:${PLATFORM_PHRASE_ALT})\\b.*$`,
        "i",
      ),
      "",
    )
    .replace(
      new RegExp(
        `\\s+\\bjeux?\\s+(?:nintendo\\s+)?(?:${PLATFORM_PHRASE_ALT})\\b.*$`,
        "i",
      ),
      "",
    )
    .replace(/\s+\bpal\b\s*(?:jeux?)?\b.*$/i, "")
    .replace(
      new RegExp(`\\bnintendo\\s+(?:${PLATFORM_PHRASE_ALT})\\s*$`, "i"),
      "",
    )
    .replace(
      new RegExp(
        `\\s+\\bnintendo\\s+(?:${PLATFORM_PHRASE_ALT})\\b\\s*(?:${SHORT_REGION_ALT || "a^"})?\\s*$`,
        "i",
      ),
      "",
    )
    .replace(
      TRAILING_FORMAT_CARRIER_ALT
        ? new RegExp(`\\s+\\b(?:${TRAILING_FORMAT_CARRIER_ALT})\\b\\s*$`, "i")
        : /$a/,
      "",
    )
    .replace(MARKETING_STICKER_RE, "")
    .replace(
      TRAILING_CONNECTOR_ALT
        ? new RegExp(`\\b(?:${TRAILING_CONNECTOR_ALT})\\s*$`, "i")
        : /$a/,
      "",
    )
    .trim();

  cleaned = cleaned.replace(CATALOG_SKU_RE, "");
  return cleaned.replace(/\s+/g, " ").trim();
}

function stripAccessorySegments(value: string): string {
  return value
    .replace(
      new RegExp(
        `\\s*(?:\\+|\\bet\\b|\\bavec\\b|\\bsans\\b)\\s*(?:wii\\s+)?(?:${CONTROLLER_RE.source})\\b.*$`,
        "i",
      ),
      "",
    )
    .replace(
      new RegExp(
        `\\s*\\+\\s*jeux?\\s+wii\\s*\\+\\s*(?:${CONTROLLER_RE.source})\\b.*$`,
        "i",
      ),
      " Wii",
    )
    .replace(/\s*\+\s*jeux?\s*$/i, "")
    .trim();
}

// A GTIN (EAN-8, UPC-A, EAN-13, GTIN-14) is an identifier, never part of a
// title: sellers paste the scanned code into their listing name. Structural
// rule (GS1 check digit), not a word list — a long number that fails the
// checksum ("Pi 3141592653589") stays.
function isValidGtin(digits: string): boolean {
  if (![8, 12, 13, 14].includes(digits.length)) return false;
  let sum = 0;
  for (let i = 0; i < digits.length - 1; i += 1) {
    const weight = (digits.length - 1 - i) % 2 === 1 ? 3 : 1;
    sum += Number(digits[i]) * weight;
  }
  return (10 - (sum % 10)) % 10 === Number(digits[digits.length - 1]);
}

function stripGtinTokens(text: string): string {
  return text.replace(/\b\d{8,14}\b/g, (token) =>
    isValidGtin(token) ? " " : token,
  );
}

export function cleanTitleForDisplay(
  name: string,
  options: {
    preservePlatformSuffix?: boolean;
    // Keep edition/budget-line words ("Classics", "Nintendo Selects"…) that are
    // part of an authoritative title ("Gottlieb Pinball Classics"), instead of
    // stripping them as listing noise. Set for canonical/trusted sources.
    preserveEditionTerms?: boolean;
    /** Canonical/trusted clean titles that affirm a leading platform prefix as integral. */
    preserveLeadingPrefixesAffirmedBy?: string[];
  } = {},
): string {
  if (!name) return name;

  let cleaned = normalizeApostrophes(name).trim();

  // Replace escaped SQL single quotes or doubled single quotes with a single quote
  cleaned = cleaned.replace(/''/g, "'");

  cleaned = stripGtinTokens(cleaned).replace(/\s+/g, " ").trim();

  // Strip emoji / pictographs / dingbats / arrows and stray double-quotes that
  // marketplace listings sprinkle into titles ("Laserdisc📀 …", '… " WALT DISNEY "').
  // They defeat canonical name lookups (TMDB/IGDB) and title scoring. Apostrophes
  // are preserved.
  cleaned = cleaned
    .replace(
      /[\u{1F000}-\u{1FAFF}\u{2190}-\u{21FF}\u{2300}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE00}-\u{FE0F}\u{200D}]/gu,
      " ",
    )
    .replace(/["“”«»]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  // Media-format and disc-count noise that the suffix/prefix lists miss because
  // it sits mid-title: "Laserdisc", "1 disque", "2 discs", "Coffret 3 DVD"…
  cleaned = cleaned
    .replace(/\blaser\s?disc\b/gi, " ")
    .replace(
      /\b\d+\s*(?:disques?|discs?|cd|dvd|blu-?rays?|vhs|k7|cassettes?|vinyles?|lps?)\b/gi,
      " ",
    )
    .replace(/^(?:jeux?\s+)?vid[eé]o(?:\s+(?:pc|console))?\b[\s:–—\-|]*/i, "")
    .replace(/\s+/g, " ")
    .trim();

  // Remove wrapping quotes if they match
  if (
    (cleaned.startsWith("'") && cleaned.endsWith("'")) ||
    (cleaned.startsWith('"') && cleaned.endsWith('"'))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }

  // Remove parenthesized/bracketed metadata first if it contains suffix words
  const bracketRegex = /[\s\-]*[([][^)]*[\])]/g;
  cleaned = cleaned.replace(bracketRegex, (match) => {
    const inner = match
      .replace(/[()[\]]/g, "")
      .toLowerCase()
      .trim();
    // Keep known device names ("Game & Watch") — "game" is also listing noise
    // and would otherwise wipe the whole parenthetical.
    if (isKnownPlatformPhrase(inner)) return match;
    const isMetadata = SUFFIX_PATTERNS.some((p) => {
      const regex = new RegExp(`\\b${escapeRegExp(p)}\\b`, "i");
      return regex.test(inner);
    });
    return isMetadata ? "" : match;
  });
  cleaned = moveTrailingSortArticleToFront(cleaned);

  // Bare "game"/"jeu" are stripped as LEADING listing noise (PREFIX_PATTERNS),
  // but as a trailing word they are usually part of the real title ("… The
  // Arcade Game", "End Game", "War Game"), so never strip them as a suffix.
  const suffixPatterns = (
    options.preservePlatformSuffix
      ? SUFFIX_PATTERNS.filter(
          (pattern) => !PLATFORM_SUFFIX_PATTERNS.has(pattern),
        )
      : SUFFIX_PATTERNS
  )
    .filter((pattern) => !SUFFIX_EXCLUDED_NOISE.has(pattern))
    .filter(
      (pattern) =>
        !options.preserveEditionTerms || !EDITION_SUFFIX_PATTERNS.has(pattern),
    );
  const suffixRegex = new RegExp(
    `\\s*\\b(?:${suffixPatterns.map((p) => escapeRegExp(p)).join("|")})\\b\\s*$`,
    "i",
  );

  // Match 4-digit years at the end (optionally preceded by typical separators or publishers)
  const publisherYearAlt =
    LISTING_PUBLISHER_SUFFIX_TERMS.map(escapeRegExp).join("|");
  const yearSuffixRegex = new RegExp(
    `\\s*(?:[\\-–|/()\\[\\]]|\\b(?:${publisherYearAlt}))\\s*\\b(?:19|20)\\d{2}\\b\\s*$`,
    "i",
  );

  const PREFIX_PATTERNS = [...LISTING_NOISE_TERMS, ...LISTING_FORMAT_TERMS];

  const prefixRegex = new RegExp(
    `^(?:${PREFIX_PATTERNS.map((p) => escapeRegExp(p)).join("|")})\\b`,
    "i",
  );

  let prev;
  do {
    prev = cleaned;
    // Clean leading/trailing punctuation and spaces first
    cleaned = stripEdgePunctuation(cleaned);
    cleaned = stripAccessorySegments(cleaned);
    cleaned = stripListingMetadataSegments(cleaned);
    cleaned = stripListingChromeNoise(cleaned);
    cleaned = stripSellerListingChrome(cleaned);

    // Remove wrapping quotes if they match
    if (
      (cleaned.startsWith("'") && cleaned.endsWith("'")) ||
      (cleaned.startsWith('"') && cleaned.endsWith('"'))
    ) {
      cleaned = cleaned.slice(1, -1).trim();
    }
    cleaned = moveTrailingSortArticleToFront(cleaned);
    cleaned = stripLeadingPlatformPrefix(cleaned, {
      preservePlatformSuffix: options.preservePlatformSuffix,
      preserveLeadingPrefixesAffirmedBy:
        options.preserveLeadingPrefixesAffirmedBy,
    });

    // Strip trailing suffix
    cleaned = cleaned
      .replace(suffixRegex, (match, offset, fullValue) => {
        const beforeMatch = normalizeForTokens(
          fullValue.slice(0, offset).trim(),
        );
        const suffix = normalizeForTokens(match.trim());
        const isOrdinalEdition =
          /(?:\d+(?:e|eme|er|re|th|st|nd|rd)?|[ivxlcdm]{1,5})\s*$/i.test(
            beforeMatch,
          ) && /^e?dition\b/.test(suffix);

        return isOrdinalEdition ? match : "";
      })
      .trim();
    // Strip trailing year suffix
    cleaned = cleaned.replace(yearSuffixRegex, "").trim();
    // Strip leading prefix (phrase list + structural pack / category / jeu+platform)
    cleaned = cleaned
      .replace(LEADING_PACK_RE, "")
      .replace(MEDIA_CATEGORY_LEADING_RE, "")
      .replace(LEADING_JEU_PLATFORM_RE, "")
      .replace(prefixRegex, (match) => {
        // Re-read current string context via the outer `cleaned` — prefixRegex
        // is ^-anchored so match is always at the start of this pass.
        const rest = cleaned.slice(match.length);
        if (
          /^game$/i.test(match.trim()) &&
          /^\s*(?:&|and)\s*watch\b/i.test(rest)
        ) {
          return match;
        }
        return "";
      })
      .trim();
  } while (cleaned !== prev);

  // Clean any remaining leading/trailing punctuation and double whitespaces
  cleaned = stripEdgePunctuation(cleaned).replace(/\s+/g, " ").trim();

  return cleaned || name;
}

const PLATFORMS = VIDEO_GAME_PLATFORM_TERMS;

function leadingPlatformPrefixAffirmedByTitles(
  title: string,
  platform: string,
  affirmedTitles: string[],
): boolean {
  if (affirmedTitles.length === 0) return false;
  const prefixRegex = new RegExp(`^${escapeRegExp(platform)}\\s+(?=\\S)`, "i");
  if (!prefixRegex.test(title)) return false;
  const titleNorm = normalizeForTokens(title);
  return affirmedTitles.some((canonical) => {
    const canonicalTrimmed = canonical.trim();
    if (!canonicalTrimmed) return false;
    if (canonicalTrimmed.toLowerCase() === title.trim().toLowerCase()) {
      return true;
    }
    if (!prefixRegex.test(canonicalTrimmed)) return false;
    return normalizeForTokens(canonicalTrimmed) === titleNorm;
  });
}

function stripLeadingPlatformPrefix(
  value: string,
  options: {
    preservePlatformSuffix?: boolean;
    preserveLeadingPrefixesAffirmedBy?: string[];
  } = {},
): string {
  const normalized = value.trim();
  if (!normalized) return normalized;

  const sortedPlatforms = [...PLATFORMS].sort((a, b) => b.length - a.length);

  // Catalog chrome "WII / Sports Island" — never an official title spelling.
  // Strip even under preservePlatformSuffix (canonicals are "Wii Sports", not
  // "Wii / …"). Space-separated prefixes still respect preserve / affirmation.
  for (const platform of sortedPlatforms) {
    const slashChrome = new RegExp(
      `^${escapeRegExp(platform)}\\s*[/|]+\\s*(?=\\S)`,
      "i",
    );
    if (slashChrome.test(normalized)) {
      return normalized.replace(slashChrome, "").trim();
    }
  }

  // Authoritative titles keep their official spelling — no leading platform strip.
  if (options.preservePlatformSuffix) return normalized;

  const affirmedBy = options.preserveLeadingPrefixesAffirmedBy ?? [];
  for (const platform of sortedPlatforms) {
    if (
      leadingPlatformPrefixAffirmedByTitles(normalized, platform, affirmedBy)
    ) {
      continue;
    }
    const regex = new RegExp(`^${escapeRegExp(platform)}\\s+(?=\\S)`, "i");
    if (regex.test(normalized)) {
      return normalized.replace(regex, "").trim();
    }
  }

  return normalized;
}

export function filterPlatformRedundancies(suggestions: string[]): string[] {
  return suggestions.filter((item, index) => {
    if (index === 0) return true;
    const itemLower = item.toLowerCase().trim();

    const prefixItem = suggestions.find((other) => {
      const otherLower = other.toLowerCase().trim();
      if (otherLower === itemLower || otherLower.length >= itemLower.length)
        return false;

      if (itemLower.startsWith(otherLower)) {
        const remaining = itemLower
          .slice(otherLower.length)
          .replace(/^[(\s\-]+|[)\s\-]+$/g, "")
          .trim();
        return PLATFORMS.includes(remaining);
      }
      return false;
    });

    return !prefixItem;
  });
}

// v40: persist the compile step's structured title decision (cleanName/
// displayName/edition) in the cache so reads stop re-stripping integral edition
// terms ("Gottlieb Pinball Classics" → "Gottlieb Pinball"). Bumped so pre-v40
// rows (no structured columns, stripped rawNames) are recomputed.
// v41: équivalence de titres data-driven — la table de traduction par-produit
// est remplacée par les alternate names providers + normalisation structurelle
// (accents, consonnes doublées) ; le matching retailer/board-game devient plus
// permissif. Bump pour que les scans cachés re-résolvent avec la nouvelle règle.
// v42: classification du type "musics" pilotée par un signal registry (provider
// mono-type musique anchoré) au lieu du word-list orchestra|soundtrack|ost|…
// dans le resolver. Bump pour re-résoudre les scans cachés sans type explicite.
// v43: câblage du signal jeu-vidéo (detectVideoGameSignal) — plateforme console
// nommée dans les annonces — jusqu'ici défini mais jamais passé par le resolver ;
// promeut `games` et écrase un faux album/film homonyme. Bump pour re-résoudre.
// v44: slugs PriceCharting avec apostrophe encodée %27 (assassin%27s-creed-iii) —
// les titres à apostrophe rataient la fiche directe (404) et résolvaient sans
// les données PriceCharting. Bump pour re-résoudre ces scans.
// v45: numéros de parution suffixés à la française (n°100bis/ter/quater) —
// volumeNumberFromTitle les ignorait, donc l'alignement de numéro traitait
// n°100bis comme n°100. Bump pour re-résoudre les titres suffixés.
// v46: iCollect — une ligne sitemap sans plateforme lit sa page au scan (la
//      plateforme fait partie de l'identité d'un jeu ; sinon platformKey nul).
// v47: PriceCharting — une carte ne prend une fiche que sur une ligne couverte,
//      sous le chemin du jeu, au numéro imprimé du printKey et au même nom
//      (« Bing Bong » devenait « Hit Bit » MSX, la N-406 une carte n°1234).
// v48: catalogues locaux en passe 0 ; RAWG / SteamGridDB choisissent leur
//      résultat contre tous les titres connus de l'objet (MatchContext), plus
//      contre la seule requête (titre FR ↔ noms EN d'une série : un épisode
//      voisin passait au hasard des lettres).
// v49: titre fusionné — parmi les titres régionaux, la locale préférée passe
//      avant le « consensus » de ressemblance (l'italien gagnait sur le FR).
// v50: titres appris de la passe 0 ajoutés aux requêtes de toutes les sources ;
//      description d'une autre langue = capacité manquante ; PrestaShop lit la
//      description longue ; ScreenScraper signale un refus d'identifiants.
// v51: les sources muettes après la passe API sont relancées avec les titres
//      appris des résultats alignés (titre canonique d'un jeu demandé en FR).
// v52: la galerie garde les images des sources acceptées via les noms du
//      code-barres ; les catalogues locaux muets sont relancés aussi.
// v53: un GTIN valide recopié dans un titre d'annonce est retiré du nom ; la
//      langue d'un texte se décide à la majorité des mots-outils (un nom
//      accentué ne rend plus une description anglaise « française »).
// v54: un titre complet donné à l'identique par plusieurs sources, qui
//      prolonge le nom demandé sans suite concurrente, devient un nom
//      d'alignement (sous-titre non saisi : « Alexandra Ledermann 2 »).
// v55: résidu bilatéral dont les deux têtes divergent (seul un mot de queue
// commun : « Cats Academy » / « Beauty Academy ») → rejet, plus d'incertain.
// v56: LaunchBox retrouve un titre écrit en un mot quand on le cherche en
// deux (« My Sims » → « MySims ») et le compte comme le même titre.
// v57: le titre mondial d'une source est redonné aux sources muettes.
// v58: OGDB (cartouches et disques européens) et Redump (disques) identifient
//      par code-barres, après confirmation sur la fiche.
// v59: « & » partagé par la demande et le titre (Mario & Sonic) n'est plus
//   un lot : chaque partie doit être là en entier (d'Hiver ≠ jeu d'été).
// v60: titre trouvé contenu dans la demande mais privé d'un mot après le début
//   commun (« Olympic Games » pour « Olympic Winter Games ») : rejeté.
// v61: `cleanSearchQuery` sans liste locale — plateformes du registre, sources
//   déclarées par les providers, traîne région / état de listingTerms.
// v62: « steelbook » est l'édition d'un film (accessoire seulement vide, ou
//   sur une étagère de jeux) ; 4K / UHD reconnus comme support, avant Blu-ray.
// v63: une annonce qui nomme une reliure (« broché », « paperback ») est un
//   livre, étrangère à une étagère de films, jeux ou musique.
// v64: un film cherché par titre passe le garde d'alignement (Corpse Bride ≠
// The Corpse Vanishes) ; « Lilo & Stitch 2 » ≠ « Lilo & Stitch » (numéro de
// suite dans un titre à « & ») ; un ISBN dans l'annonce vaut reliure.
// v65: la passe scrape cherche aussi avec les titres et codes-barres appris
// des résultats alignés (saisie fautive « Caleba's » → « Cabela's »).
// v66: geedie et smartoys relisent leurs pages de recherche (parseurs cassés
//   depuis fin novembre) ; smartoys confirme un code-barres par son JSON-LD.
// v67: okkazeo répond de nouveau (en-têtes Sec-Fetch d'une navigation),
//   chipweld retiré, plus de variantes « d'la » / « d'Brandonsbury ».
// v68: Gibert ne prend plus le menu et les promotions d'une recherche vide
//   pour des résultats ; alias d'éditions bornés à 5 s par source.
// v69: TMDB compare aussi le titre original et exige un titre aligné ; la
//   fiche en cache ne réinjecte plus ses alias.
// v70: Bubble résout l'EAN via Algolia et confirme le GTIN de la fiche.
// v71: numéro de tome nu (« Naruto 37 ») ; JSON lu derrière Byparr ; ISBN
//   d'une édition étrangère non relancé ; noms de repli sans notice « / auteur ».
// v72: Bubble cherche aussi les titres dans Algolia (plus d'index sitemaps),
//   jamais un autre tome ; clés Algolia relues sur les sites.
// v73: libraires, recherche nominale : un autre tome est refusé même sous-titré,
//   le sous-titre après le tome demandé ne dilue plus la similarité.
// v74: noms de repli classés par région attestée (titres régionaux TMDB)
//   avant la langue devinée ; RAWG ne prend plus la jaquette Cover Project.
// v75: chasseauxlivres lit enfin ses pages de résultats rendues par Byparr.
// v76: chasseauxlivres n'ouvre plus une fiche dont l'URL porte un autre EAN.
// v77: chasseauxlivres, sans EAN, n'ouvre que les lignes qui ressemblent au nom.
// v78: Cover Project cherche sur le vrai moteur du site (page du jeu aligné).
// v79: booknode repasse par Byparr (lecteur tiers retiré), une seule recherche.
// v80: noms de repli dédoublonnés sans tenir compte des accents ; pas de fiche
//   d'un autre numéro ouverte ; titres d'annonce hors des alias fusionnés.
// v81: un numéro à suffixe sans marqueur (« 102bis ») n'est plus un mot
// d'identité ni de la série cherchée : la fiche « n°102bis » s'aligne, et
//   bedetheque cherche la série seule.
// v82: bedetheque lit le titre d'album dans `h2.bdt-ah-sub` (le premier
//   `<h2>` de la page est devenu « Connexion »).
// v83: texte des sources décodé à l'entrée (« l&#039;ombre » → « l'ombre »).
// v84: couverture partagée par des objets incompatibles retirée, accord
//   visuel des sources dans le classement des couvertures (ADR-042).
// v85: l'image partagée est aussi écartée après la préservation de galerie et
//   de l'image principale de la fiche ; l'Affiche auto se vide sans couverture.
// v86: l'image partagée est marquée (`sharedWith`) au lieu d'être retirée,
//   jamais couverture ; l'accord de deux sources de l'objet la protège.
// v87: apostrophes typographiques normalisées dans les titres ;
//   `textMatchKey` garde les marques des écritures non latines (dakuten).
// v88: les titres LaunchBox décodent toutes les entités HTML (décodeur
//   commun `lib/text/html.ts`), plus seulement cinq.
// v89: le titre de repli (recherche de fiche de référence, média de jeu,
//   film par titre) est celui que les annonces corroborent, plus la première
//   annonce d'une source préférée ; une voix et un poids par source.
// v90: un titre sans numéro de tome ne l'emporte plus sur un titre numéroté du
//   même code-barres, et deux titres du même tome font un seul candidat ;
//   Google Books entre dans le consensus des livres.
// v91: PriceCharting et AchatMoinsCher lisent leur HTML par Cheerio ; liens
//   et adresses d'images sont décodés (`&#43;` coupait une URL PriceCharting
//   à son `#`, `&amp;` restait dans les jaquettes AchatMoinsCher) ; les
//   produits suggérés d'une fiche AchatMoinsCher ne sont plus des jaquettes.
// v92: LDDb lit son HTML par Cheerio ; la ligne d'un résultat est celle de
//   son lien (année, pays, « Cancelled » des identifiants à zéros), les
//   titres d'un seul mot et les titres surlignés ne sont plus perdus.
// v93: Babelio lit sa mise en page actuelle (JSON-LD Book, tableau
//   bibliographique, grille de recherche) : fiches et recherche HTML étaient
//   vides depuis sa refonte.
// v94: Planète BD suit sa refonte (recherche `/recherche.html`, fiches lues
//   par JSON-LD Book) : recherche vide, ISBN et auteurs perdus depuis.
// v95: Freakxy ne prend plus le badge de remise (« - 6% ») pour un prix de
//   6 € sur les articles dématérialisés sans prix affiché.
// v96: OGDB lit le système dans sa cellule (« Nintendo Super Famicom/SNES »,
//   la balise <title> coupait au « / » : pas de plateforme) et un développeur
//   par ligne (« Nintendo Co., Ltd. » n'est plus coupé en deux).
// v97: Gibert lit sa fiche sans JSON-LD : titre du <h1> (et non le titre de
//   référencement « … livre pas cher - … »), contributeurs sans traducteur,
//   résumé, jaquette (sans l'image « no_image »).
// v98: Esprit Jeu lit son Product JSON-LD : recherche réparée (fiches hors
//   /jeu-de-societe/), GTIN enfin lu, prix de l'offre (et non le premier
//   `bp_prix`, souvent une suggestion), pages décodées en Windows-1252.
// v105: Canal BD ne lit plus les ~30 promos du menu comme résultats de
//   recherche (elles passaient avant les vrais résultats, coupés à 4–8).
// v106: Furet du Nord suit son passage sous ePagine (fiches
//   `/livre/<EAN>-…/`) : recherche réparée (0 résultat depuis), auteurs un
//   par un, nombre de pages lu.
// v107: Okkazeo et MyLudo passent par le résolveur de catalogue commun :
//   Okkazeo cherche aussi par le seul code-barres quand l'objet n'a pas de nom.
export const BARCODE_CACHE_VERSION = "canonical-v107";
export function versionProvider(provider: string): string {
  return provider.includes(BARCODE_CACHE_VERSION)
    ? provider
    : `${provider}+${BARCODE_CACHE_VERSION}`;
}

export {
  hasExplicitVolumeMarker,
  priceListingVolumeConflictsWithItem,
} from "@/core/enrich/titles/volumeNumber";

function normalizeEditionSubtitleTokens(value: string): string {
  return normalizeForTokens(value)
    .replace(/\b20\s*eme\s*anniversaire\b/g, "20yearcelebration")
    .replace(/\bcelebration\s*des\s*20\s*ans\b/g, "20yearcelebration")
    .replace(
      /\b20\s*year\s*celebration(?:\s*edition)?\b/g,
      "20yearcelebration",
    );
}

function stripEditionSubtitleMarkers(value: string): string {
  return normalizeEditionSubtitleTokens(value)
    .replace(/\b20yearcelebration\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Strip marketplace noise before comparing magazine/comic price listing titles. */
export function normalizePriceListingForComparison(value: string): string {
  let text = value
    .replace(/^\s*(?:\w{3}\d{2}\s*--\s*)+/i, "")
    .replace(/^\s*-\s*/, "")
    .replace(/\s*[/|]\s*[^/|]+$/, "")
    .replace(/^\s*(?:livre|magazine|revue|comic|bd|album)\s+/i, "")
    // Seller year tags: "annee 2005 - N° 128"
    .replace(/\bann[eé]e\s+\d{4}\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  // Keep through the issue marker (n° / Numéro / No.) and drop calendar/seller
  // tails: "Numéro 87 Octobre 1998", "n°081 - Occasion".
  const volumeTail = text.match(
    /^(.*?\b(?:n[°º]|n\s+|#\s*|num(?:e|é)?ro\s+|no\.?\s*)\s*0*\d+(?:\s*bis)?)\b(.*)$/i,
  );
  if (volumeTail?.[2]?.trim()) {
    text = volumeTail[1].trim();
  }

  return text.replace(/\s+/g, " ").trim();
}

/** Marketplace price rows: strict match first, then FR/EN edition subtitle variants. */
export function priceListingMatchesAnyItemName(
  itemNames: string[],
  listingName?: string | null,
  options?: { shelfType?: string | null },
): boolean {
  if (!listingName?.trim()) return true;

  const listing = listingName.trim();
  if (
    listingLooksLikeGameAccessory(listing, { shelfType: options?.shelfType })
  ) {
    return false;
  }

  return itemNames.some((name) => {
    if (
      !priceListingSharesItemIdentity(name, listing, {
        shelfType: options?.shelfType,
      })
    ) {
      return false;
    }
    // Hardware: residual (via priceListingSharesItemIdentity) is the single
    // identity gate — do not re-judge with areLikelySameProduct (Bleu≠Blue).
    if (options?.shelfType === "hardware") {
      return true;
    }
    if (barcodeListingMatchesItem(name, listing)) return true;

    const itemIssue = volumeNumberFromTitle(name);
    const listingIssue = volumeNumberFromPriceListing(name, listing);
    if (itemIssue && listingIssue && itemIssue !== listingIssue) return false;
    if (
      listingIssue &&
      !itemIssue &&
      /\b(?:volume|vol|tome)\s*\d+\b/i.test(listing)
    ) {
      return false;
    }

    const listingForCompare = normalizePriceListingForComparison(listing);
    const itemCore = stripEditionSubtitleMarkers(name);
    const listingCore = stripEditionSubtitleMarkers(listingForCompare);
    if (!itemCore || !listingCore) return false;
    if (
      isShortSingleWordTitle(name) &&
      !shortTitleListingIsCompatible(
        normalizeForTokens(cleanSearchQuery(name) || name)
          .split(/\s+/)
          .filter(Boolean)[0] ?? "",
        listing,
      )
    ) {
      return false;
    }
    if (!tieredEditionListingMatchesItem(name, listing)) {
      return false;
    }
    return areLikelySameProduct(itemCore, listingCore);
  });
}

const PRICE_LISTING_LEADING_TOKENS = new Set([
  ...IDENTITY_FUNCTION_WORDS,
  ...IDENTITY_PLATFORM_NOISE_TOKENS,
  ...IDENTITY_MEDIA_CATEGORY_TOKENS,
  "edition",
  "ed",
]);

function isShortSingleWordTitle(itemName: string): boolean {
  const tokens = normalizeForTokens(cleanSearchQuery(itemName) || itemName)
    .split(/\s+/)
    .filter(Boolean);
  return tokens.length === 1 && tokens[0]!.length >= 4;
}

function shortTitleListingIsCompatible(
  itemWord: string,
  listingName: string,
): boolean {
  const listingNorm = normalizeForTokens(
    cleanSearchQuery(listingName) || listingName,
  );
  const listingTokens = listingNorm.split(/\s+/).filter(Boolean);
  if (listingTokens.length === 0) return false;

  const titleIndex = listingTokens.indexOf(itemWord);
  if (titleIndex === -1) return false;

  if (titleIndex > 0) {
    const leading = listingTokens.slice(0, titleIndex);
    if (
      leading.length > 0 &&
      !leading.every((token) => PRICE_LISTING_LEADING_TOKENS.has(token))
    ) {
      return false;
    }
  }

  const trailing = listingTokens.slice(titleIndex + 1);
  if (
    trailing.some(
      (token) =>
        /^[a-z]{0,3}\d{2,}[a-z0-9]*$/i.test(token) || /^\d+l$/i.test(token),
    )
  ) {
    return false;
  }

  return true;
}

function extractTieredEditionKeys(text: string): string[] {
  const norm = normalizeForTokens(text);
  const keys: string[] = [];
  if (/\bsuper\s+deluxe\b/.test(norm)) keys.push("super deluxe");
  if (containsGameOfTheYearEdition(norm)) keys.push("goty");
  if (/\bultimate\b/.test(norm)) keys.push("ultimate");
  if (/\bdefinitive\b/.test(norm)) keys.push("definitive");
  if (/\bcollector/.test(norm)) keys.push("collector");
  if (/\bdeluxe\b/.test(norm) && !keys.includes("super deluxe")) {
    keys.push("deluxe");
  }
  return keys;
}

/** Blocks Deluxe vs Super Deluxe, base vs Deluxe, GOTY vs standard, etc. */
export function tieredEditionListingMatchesItem(
  itemName: string,
  listingName: string,
): boolean {
  const itemKeys = extractTieredEditionKeys(itemName);
  const listingKeys = extractTieredEditionKeys(listingName);
  if (itemKeys.length === 0 && listingKeys.length === 0) return true;
  if (itemKeys.length === 0 || listingKeys.length === 0) return false;

  const itemPrimary = itemKeys[0]!;
  const listingPrimary = listingKeys[0]!;
  return itemPrimary === listingPrimary;
}

export function barcodeListingMatchesItem(
  itemName: string,
  listingName?: string | null,
): boolean {
  const listing = listingName?.trim();
  if (!listing) return true;
  if (isLotListing(listing)) return false;
  if (listingLooksLikeNonBookProduct(listing)) return false;

  const itemIssue = volumeNumberFromTitle(itemName);
  const listingIssue = volumeNumberFromTitle(listing);
  if (itemIssue && listingIssue && itemIssue !== listingIssue) return false;
  if (
    listingIssue &&
    !itemIssue &&
    /\b(?:volume|vol|tome)\s*\d+\b/i.test(listing)
  ) {
    return false;
  }
  if (itemIssue && explicitVolumeNumbers(listing).length > 1) return false;

  if (!tieredEditionListingMatchesItem(itemName, listing)) {
    return false;
  }

  if (isShortSingleWordTitle(itemName)) {
    const itemWord = normalizeForTokens(cleanSearchQuery(itemName) || itemName)
      .split(/\s+/)
      .filter(Boolean)[0];
    if (!itemWord || !shortTitleListingIsCompatible(itemWord, listing)) {
      return false;
    }
  }

  return areLikelySameProduct(itemName, listing);
}

/** Console model numbers embedded in platform aliases (2600, 7800, 360…). */
const PLATFORM_MODEL_NUMBER_TOKENS = new Set(
  VIDEO_GAME_PLATFORM_TERMS.flatMap((term) =>
    term.split(/\s+/).filter((part) => /^\d{3,}$/.test(part)),
  ),
);

/**
 * Publisher phrase fragments that are also product identity ("Switch Sports",
 * "EA Games" catalogue lines). Keep them out of the flattened noise bag so
 * spinoff detection still sees the lead token.
 */
const PUBLISHER_FRAGMENT_PRODUCT_IDENTITY = new Set([
  "sports",
  "games",
  "game",
]);

const PRODUCT_COMPARE_NOISE_TOKENS = new Set(
  [
    ...LISTING_NOISE_TERMS,
    ...LISTING_CONDITION_TERMS,
    ...LISTING_REGION_TERMS,
    ...LISTING_FORMAT_TERMS,
    ...ERA_ADJECTIVE_TERMS,
    ...LISTING_PUBLISHER_SUFFIX_TERMS,
    ...LISTING_CALENDAR_MONTH_TERMS,
    ...LISTING_EDITION_PACKAGING_EXTRA_TERMS,
    ...GAME_EDITION_TERMS,
    ...IDENTITY_VOLUME_STOP_WORDS,
    "cartouche",
    "retro",
    "vcs",
    "windows",
    "walt",
    "annee",
    "année",
    // PriceCharting hardware chrome ("Nintendo 64 System", "… Console") —
    // same SKU as the bare console name, not a spinoff lead.
    "console",
    "consoles",
    "system",
    "systems",
  ].flatMap((term) =>
    normalizeForTokens(term)
      .split(/\s+/)
      .filter(
        (token) =>
          token.length >= 3 && !PUBLISHER_FRAGMENT_PRODUCT_IDENTITY.has(token),
      ),
  ),
);

const PLATFORM_PHRASE_MATCHER = createVideoGamePlatformMatcher("gi");

/**
 * Drops registry-known platform phrases ("wii", "playstation 4", …) from an
 * already-normalized title. The platform is carried as a separate compared fact
 * (`platformKey`), so a platform word inside one source's title is identity
 * noise — it biases title similarity down and splits clusters of the same
 * product ("Zelda Twilight Princess" vs "The Legend of Zelda: Twilight
 * Princess (Wii)").
 */
export function stripPlatformPhrasesForProductCompare(value: string): string {
  return value
    .replace(PLATFORM_PHRASE_MATCHER, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function sequelIndicatorsForProductCompare(normStr: string): Set<string> {
  const indicators = getSequelIndicators(
    stripPlatformPhrasesForProductCompare(normStr),
  );
  for (const model of PLATFORM_MODEL_NUMBER_TOKENS) {
    indicators.delete(model);
  }
  return indicators;
}

function significantProductCompareToken(token: string): boolean {
  // Length 3 catches short product words ("cup") while still ignoring "du"/"de".
  if (token.length < 3) return false;
  if (PRODUCT_COMPARE_NOISE_TOKENS.has(token)) return false;
  if (PLATFORM_MODEL_NUMBER_TOKENS.has(token)) return false;
  return true;
}

/** True when `needle` is a leading token prefix of `haystack`, allowing compounds. */
function productCompareTokensAreLeadingPrefix(
  needle: string[],
  haystack: string[],
): boolean {
  let i = 0;
  let j = 0;
  while (i < needle.length && j < haystack.length) {
    if (needle[i] === haystack[j]) {
      i += 1;
      j += 1;
      continue;
    }
    if (
      i + 1 < needle.length &&
      `${needle[i]}${needle[i + 1]}` === haystack[j]
    ) {
      i += 2;
      j += 1;
      continue;
    }
    if (
      j + 1 < haystack.length &&
      needle[i] === `${haystack[j]}${haystack[j + 1]}`
    ) {
      i += 1;
      j += 2;
      continue;
    }
    return false;
  }
  return i === needle.length;
}

function productCompareSpaceFoldedEqual(a: string, b: string): boolean {
  return a.replace(/\s+/g, "") === b.replace(/\s+/g, "");
}

function listingAddsDistinctSpinoffLead(
  itemNorm: string,
  listingNorm: string,
): boolean {
  if (!listingNorm.startsWith(`${itemNorm} `)) return false;
  const extras = listingNorm
    .slice(itemNorm.length + 1)
    .split(/\s+/)
    .filter(Boolean);
  const firstExtra = extras[0];
  if (!firstExtra || firstExtra.length < 4) return false;
  // Marketplace region/condition noise ("version française", "PAL", …) is not a
  // distinct product lead — unlike "Metal Slug Tactics".
  if (PRODUCT_COMPARE_NOISE_TOKENS.has(firstExtra)) return false;
  // "Remastered" / "GOTY" / "Deluxe" name the same SKU, not a spinoff product.
  if (EDITION_SUFFIX_PATTERNS.has(firstExtra)) return false;
  if (getSequelIndicators(firstExtra).size > 0) return false;

  const moreIdentity = extras
    .slice(1)
    .some(
      (token) =>
        token.length >= 3 &&
        !PRODUCT_COMPARE_NOISE_TOKENS.has(token) &&
        !EDITION_SUFFIX_PATTERNS.has(token) &&
        getSequelIndicators(token).size === 0,
    );

  // Short leading marker + model/code ("Super Vehicle-001") = same SKU alias,
  // not a spinoff. Short marker alone ("Super") = series line. Longer first
  // tokens ("Tactics") or short + prose subtitle ("Road to …") = spinoff.
  if (/^[a-z]+$/i.test(firstExtra) && firstExtra.length <= 5) {
    if (!moreIdentity) return false;
    if (extras.slice(1).some((token) => /\d/.test(token))) return false;
  }
  return true;
}

/**
 * True when `longerTitle` starts with `baseTitle` then adds a distinct product
 * lead ("FIFA 2002: Road to …", "Metal Slug Tactics"). Punctuation is normalized
 * so a colon after the year does not hide the spinoff.
 */
export function listingIsDistinctProductSpinoff(
  baseTitle: string,
  longerTitle: string,
): boolean {
  const base = normalizeForTokens(cleanSearchQuery(baseTitle) || baseTitle)
    .replace(/[:;|/]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const longer = normalizeForTokens(
    cleanSearchQuery(longerTitle) || longerTitle,
  )
    .replace(/[:;|/]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!base || !longer) return false;
  return listingAddsDistinctSpinoffLead(base, longer);
}

function normalizeTitleForProductCompare(value: string): string {
  return foldHardwareCapacityUnitsInTitle(
    normalizeForTokens(cleanSearchQuery(value) || value)
      .replace(/[:;|/]/g, " ")
      // Join hyphenated compounds so "Spider-Man" ↔ "Spiderman".
      .replace(/-/g, "")
      .replace(/\s+/g, " ")
      .trim(),
  );
}

function productCompareTokenSets(
  a: string,
  b: string,
): {
  onlyA: string[];
  onlyB: string[];
  shared: string[];
} | null {
  const aNorm = normalizeTitleForProductCompare(a);
  const bNorm = normalizeTitleForProductCompare(b);
  if (!aNorm || !bNorm) return null;
  const aCompare = stripPlatformPhrasesForProductCompare(aNorm)
    .replace(/[.’']/g, " ")
    .replace(/\b(\d+)\s*(bis|ter|quater)\b/gi, "$1$2")
    .replace(/\s+/g, " ")
    .trim();
  const bCompare = stripPlatformPhrasesForProductCompare(bNorm)
    .replace(/[.’']/g, " ")
    .replace(/\b(\d+)\s*(bis|ter|quater)\b/gi, "$1$2")
    .replace(/\s+/g, " ")
    .trim();
  const aTokens = new Set(aCompare.split(/[^a-z0-9]+/).filter(Boolean));
  const bTokens = new Set(bCompare.split(/[^a-z0-9]+/).filter(Boolean));
  const onlyA = [...aTokens].filter(
    (token) => significantProductCompareToken(token) && !bTokens.has(token),
  );
  const onlyB = [...bTokens].filter(
    (token) => significantProductCompareToken(token) && !aTokens.has(token),
  );
  const shared = [...aTokens].filter(
    (token) => significantProductCompareToken(token) && bTokens.has(token),
  );
  return { onlyA, onlyB, shared };
}

/**
 * True when `alias` only adds product identity on top of `primary` (shared stem
 * + 2+ exclusive tokens) — e.g. "FIFA Soccer 2002: Major League Soccer" beside
 * "FIFA 2002". Regional FR/EN pairs keep exclusive tokens on both sides and
 * return false.
 */
export function listingOnlyAddsProductIdentity(
  primary: string,
  alias: string,
): boolean {
  const exclusives = productCompareTokenSets(primary, alias);
  if (!exclusives) return false;
  const onlyBProduct = exclusives.onlyB.filter(
    (token) => !EDITION_SUFFIX_PATTERNS.has(token),
  );
  return exclusives.onlyA.length === 0 && onlyBProduct.length >= 2;
}

function isEditionOnlyExtension(primary: string, alias: string): boolean {
  const exclusives = productCompareTokenSets(primary, alias);
  if (!exclusives) return false;
  if (exclusives.onlyA.length > 0) return false;
  if (exclusives.onlyB.length === 0) return false;
  return exclusives.onlyB.every((token) => EDITION_SUFFIX_PATTERNS.has(token));
}

/** Shared token beyond the common leading franchise/sequel stem (e.g. "electro"). */
function aliasesShareDistinctiveProductToken(
  primary: string,
  alias: string,
): boolean {
  const exclusives = productCompareTokenSets(primary, alias);
  if (!exclusives) return false;
  const aNorm = normalizeTitleForProductCompare(primary);
  const bNorm = normalizeTitleForProductCompare(alias);
  if (!aNorm || !bNorm) return false;
  const aTokens = aNorm.split(/\s+/).filter(Boolean);
  const bTokens = bNorm.split(/\s+/).filter(Boolean);
  let prefixLen = 0;
  while (
    prefixLen < aTokens.length &&
    prefixLen < bTokens.length &&
    aTokens[prefixLen] === bTokens[prefixLen]
  ) {
    prefixLen++;
  }
  const beyondPrefix = new Set([
    ...aTokens.slice(prefixLen),
    ...bTokens.slice(prefixLen),
  ]);
  return exclusives.shared.some(
    (token) =>
      beyondPrefix.has(token) &&
      token.length >= 5 &&
      !/^\d+$/.test(token) &&
      !EDITION_SUFFIX_PATTERNS.has(token),
  );
}

/**
 * FR/EN subtitle pairs share a franchise stem and each side adds its own words
 * ("Alice : Retour…" ↔ "Alice: Madness Returns"). Numbered siblings that only
 * share a franchise+sequel stem ("… Electro" vs "… Sinister Six") are rejected.
 */
function aliasesLookLikeRegionalTitlePair(
  primary: string,
  alias: string,
): boolean {
  const exclusives = productCompareTokenSets(primary, alias);
  if (!exclusives) return false;
  if (exclusives.shared.length === 0) return false;
  if (exclusives.onlyA.length === 0 || exclusives.onlyB.length === 0) {
    return false;
  }
  // Sequel digits are length-1 so they never enter `exclusives.shared` — read
  // them from the raw normalized titles instead.
  const aTokens = normalizeTitleForProductCompare(primary)
    .split(/\s+/)
    .filter(Boolean);
  const bTokens = normalizeTitleForProductCompare(alias)
    .split(/\s+/)
    .filter(Boolean);
  const sharedRaw = aTokens.filter((token) => bTokens.includes(token));
  if (sharedRaw.some((token) => /^\d+$/.test(token))) return false;
  return true;
}

/**
 * Metadata alias safe to include in marketplace / PriceCharting lookup queries.
 * Keeps same-product, edition variants (Remastered), and regional titles; drops
 * spinoffs, one-sided extensions, and bare franchise prefixes.
 */
export function aliasBelongsInPriceLookup(
  primary: string,
  alias: string,
): boolean {
  if (aliasIsLeadingFranchisePrefixOf(primary, alias)) return false;
  if (isEditionOnlyExtension(primary, alias)) return true;
  if (areLikelySameProduct(primary, alias)) return true;
  if (
    listingIsDistinctProductSpinoff(primary, alias) ||
    listingIsDistinctProductSpinoff(alias, primary)
  ) {
    return false;
  }
  if (listingOnlyAddsProductIdentity(primary, alias)) return false;
  // FR/EN subtitles ("La Revanche d'Electro" ↔ "Enter Electro") share a
  // distinctive token beyond the franchise stem; siblings ("Sinister Six") do
  // not. Pure regional pairs without a shared subtitle word still keep.
  if (aliasesShareDistinctiveProductToken(primary, alias)) return true;
  if (aliasesLookLikeRegionalTitlePair(primary, alias)) return true;
  return false;
}

function aliasIsLeadingFranchisePrefixOf(
  primary: string,
  alias: string,
): boolean {
  const primaryNorm = normalizeTitleForProductCompare(primary);
  const aliasNorm = normalizeTitleForProductCompare(alias);
  if (!primaryNorm || !aliasNorm) return false;
  // Keep single-digit sequel markers ("2") — length>1 would drop them and
  // miss "Spider-Man 2" as a bare franchise prefix of the Electro subtitle.
  const keepToken = (t: string) => t.length > 1 || /^\d+$/.test(t);
  const primaryTokens = primaryNorm.split(/\s+/).filter(keepToken);
  const aliasTokens = aliasNorm.split(/\s+/).filter(keepToken);
  if (aliasTokens.length < 2) return false;
  if (primaryTokens.length <= aliasTokens.length) return false;
  return aliasTokens.every((token, index) => primaryTokens[index] === token);
}

export function areLikelySameProduct(a: string, b: string): boolean {
  const aNorm = normalizeTitleForProductCompare(a);
  const bNorm = normalizeTitleForProductCompare(b);
  if (!aNorm || !bNorm) return false;
  if (aNorm === bNorm) {
    return true;
  }

  if (listingAddsDistinctSpinoffLead(aNorm, bNorm)) {
    return false;
  }

  // "Game 1" names the first/base game, i.e. the same product as the unnumbered
  // "Game" — so a lone "1" must not make them look like different entries (a
  // noisy listing "… 1 Complete in" vs the canonical base). Drop it before
  // comparing; "Game 2" still stays distinct from both.
  const dropBaseOne = (set: Set<string>) => {
    set.delete("1");
    return set;
  };
  const aIndicators = dropBaseOne(sequelIndicatorsForProductCompare(aNorm));
  const bIndicators = dropBaseOne(sequelIndicatorsForProductCompare(bNorm));
  if (aIndicators.size !== bIndicators.size) return false;
  for (const indicator of aIndicators) {
    if (!bIndicators.has(indicator)) return false;
  }

  if (listingLooksLikeNonBookProduct(b) && !listingLooksLikeNonBookProduct(a)) {
    return false;
  }

  const aCompare = stripPlatformPhrasesForProductCompare(aNorm)
    .replace(/[.’']/g, " ")
    .replace(/-/g, " ")
    .replace(/\b(\d+)\s*(bis|ter|quater)\b/gi, "$1$2")
    .replace(/\s+/g, " ")
    .trim();
  const bCompare = stripPlatformPhrasesForProductCompare(bNorm)
    .replace(/[.’']/g, " ")
    .replace(/-/g, " ")
    .replace(/\b(\d+)\s*(bis|ter|quater)\b/gi, "$1$2")
    .replace(/\s+/g, " ")
    .trim();

  if (aCompare === bCompare) {
    return true;
  }

  // "Pac-Man" ↔ "Pac Man" / "Spider-Man" ↔ "Spiderman" after hyphen join.
  if (productCompareSpaceFoldedEqual(aCompare, bCompare)) {
    return true;
  }

  if (aCompare.includes(bCompare)) {
    return true;
  }

  if (bCompare.includes(aCompare)) {
    // Listing contains the item title as a substring ("… fifa 2002") — only
    // accept when the surrounding tokens are marketplace noise, not a sibling
    // product ("Coupe du Monde Fifa 2002"). Longer official titles that keep
    // the item as a leading token prefix stay aligned (Metal Slug ⊂ … Vehicle).
    const aToks = aCompare.split(/[^a-z0-9]+/).filter(Boolean);
    const bToks = bCompare.split(/[^a-z0-9]+/).filter(Boolean);
    if (productCompareTokensAreLeadingPrefix(aToks, bToks)) return true;

    const extras = bCompare
      .replace(aCompare, " ")
      .split(/[^a-z0-9]+/)
      .filter((token) => significantProductCompareToken(token));
    if (extras.length >= 2) return false;
    if (extras.length === 0) return true;
  }

  // Compound-aware prefix when space-fold hides a hyphen join
  // ("jr pacman" ⊂ "jr pac man jeu atari…").
  {
    const aToks = aCompare.split(/[^a-z0-9]+/).filter(Boolean);
    const bToks = bCompare.split(/[^a-z0-9]+/).filter(Boolean);
    if (
      aToks.length > 0 &&
      bToks.length > aToks.length &&
      productCompareTokensAreLeadingPrefix(aToks, bToks)
    ) {
      return true;
    }
    if (
      bToks.length > 0 &&
      aToks.length > bToks.length &&
      productCompareTokensAreLeadingPrefix(bToks, aToks)
    ) {
      return true;
    }
  }

  const aTokens = new Set(aCompare.split(/[^a-z0-9]+/).filter(Boolean));
  const bTokens = new Set(bCompare.split(/[^a-z0-9]+/).filter(Boolean));
  const onlyA = [...aTokens].filter(
    (token) => significantProductCompareToken(token) && !bTokens.has(token),
  );
  const onlyB = [...bTokens].filter(
    (token) => significantProductCompareToken(token) && !aTokens.has(token),
  );
  const artBookLike =
    /\b(?:book|livre|tome|edition|making|art|creation|histoire|manga|bd)\b/i.test(
      `${a} ${b}`,
    );
  // Franchise siblings share a lead ("James Bond 007 …", "FIFA …") but name a
  // different product. Skip this gate for art-book FR/EN title pairs.
  if (!artBookLike) {
    if (onlyA.length > 0 && onlyB.length > 0) return false;
    if (onlyA.length === 0 && onlyB.length >= 2) return false;
  }

  const intersection = [...aTokens].filter(
    (token) => token.length >= 3 && bTokens.has(token),
  );
  const dist = editDistance(aCompare, bCompare);
  const maxLen = Math.max(aCompare.length, bCompare.length);
  const similarity = maxLen > 0 ? 1 - dist / maxLen : 0;
  const aFirstSig = [...aTokens].find((token) => token.length >= 3);
  const bFirstSig = [...bTokens].find((token) => token.length >= 3);

  if (
    intersection.some((token) => token.length >= 5) &&
    /\b(?:book|livre|tome|edition|making|art|creation|histoire|manga|bd)\b/i.test(
      `${a} ${b}`,
    )
  ) {
    if (intersection.length >= 2) return true;
    const itemSigTokens = [...aTokens].filter((token) => token.length > 2);
    if (itemSigTokens.length >= 2) {
      const matchedCount = itemSigTokens.filter((token) =>
        bTokens.has(token),
      ).length;
      return matchedCount >= 2;
    }
    const itemPrimary = itemSigTokens[0];
    return !!itemPrimary && bTokens.has(itemPrimary);
  }

  return (
    similarity > 0.42 ||
    intersection.length >= 2 ||
    (!!aFirstSig && aFirstSig === bFirstSig && similarity > 0.22)
  );
}
