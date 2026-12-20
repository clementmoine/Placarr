/**
 * Comparaison d'un titre d'annonce (prix, code-barres) avec un objet : même
 * produit, même édition, même tome, ou un dérivé distinct. Sorti de
 * `titleUtils.ts`, qui garde le nettoyage des titres affichés et la version
 * du cache des codes-barres.
 */
import { editDistance } from "@/lib/text/editDistance";
import { cleanSearchQuery } from "@/core/enrich/search/query";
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
  LISTING_PUBLISHER_SUFFIX_TERMS,
  LISTING_REGION_TERMS,
  containsGameOfTheYearEdition,
} from "@/core/identify/listingTerms";
import { isLotListing } from "@/core/identify/listingLot";
import { ERA_ADJECTIVE_TERMS } from "@/core/identify/listingChrome";
import {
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
import { priceListingSharesItemIdentity } from "@/core/commerce/retailer/titleMatch";
import {
  EDITION_SUFFIX_PATTERNS,
  getSequelIndicators,
} from "@/core/identify/titleUtils";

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
