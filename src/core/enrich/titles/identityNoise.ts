/**
 * Shared identity-noise taxonomies for residual matching and title gates.
 * Prefer registry / listingTerms over parallel word lists.
 */
import { normalizeForTokens } from "@/core/enrich/titles/normalize";
import { VOLUME_KEYWORD_PATTERN } from "@/core/enrich/titles/volumeNumber";
import {
  GAME_EDITION_TERMS,
  LISTING_DISCARD_PACKAGING_NOUNS,
  LISTING_EDITION_PACKAGING_EXTRA_TERMS,
  LISTING_LOT_PLURAL_GAME_NOUNS,
  LISTING_NOISE_TERMS,
  LISTING_REGION_TERMS,
} from "@/core/identify/listingTerms";
import {
  VIDEO_GAME_PLATFORM_TERMS,
  VIDEO_GAME_PLATFORM_TOKEN_TERMS,
  detectVideoGamePlatformKey,
} from "@/core/identify/platforms/platformList";
import { foldDiacritics } from "@/lib/text/fold";

/**
 * Closed function-word taxonomy (articles / light prepositions).
 * Not product vocabulary.
 */
export const IDENTITY_FUNCTION_WORDS: ReadonlySet<string> = new Set([
  "a",
  "an",
  "and",
  "au",
  "aux",
  "d",
  "de",
  "des",
  "du",
  "el",
  "en",
  "et",
  "for",
  "l",
  "la",
  "le",
  "les",
  "of",
  "on",
  "or",
  "ou",
  "pour",
  "sur",
  "the",
  "un",
  "une",
  "with",
  "avec",
  "y",
]);

/**
 * Leading articles only — safe to strip in product-line token streams.
 * Do not include conjunctions ("and" / "et"): they sit inside franchise names
 * ("Ratchet and Clank") and must stay as identity.
 */
export const IDENTITY_LEADING_ARTICLES: ReadonlySet<string> = new Set([
  "a",
  "an",
  "au",
  "aux",
  "d",
  "de",
  "des",
  "du",
  "el",
  "l",
  "la",
  "le",
  "les",
  "of",
  "the",
  "un",
  "une",
]);

/**
 * Edition packaging tokens from `GAME_EDITION_TERMS` (central taxonomy).
 * Single-token terms are kept as-is. Multi-word `… edition` phrases contribute
 * their qualifier tokens (`special edition` → `special`). Other multi-word
 * labels are compacted so fragments like `game` are not treated as noise.
 */
export const IDENTITY_EDITION_PACKAGING_TOKENS: ReadonlySet<string> = new Set(
  [...GAME_EDITION_TERMS, ...LISTING_EDITION_PACKAGING_EXTRA_TERMS].flatMap(
    (term) => {
      const normalized = normalizeForTokens(term)
        .replace(/[’‘']/g, "")
        .replace(/\s+/g, " ")
        .trim();
      if (!normalized) return [];
      const parts = normalized.split(/\s+/).filter(Boolean);
      if (parts.length === 1) return parts;
      const isEditionPhrase = parts.some(
        (t) => t === "edition" || t === "editions",
      );
      if (isEditionPhrase) {
        return parts.filter(
          (t) =>
            t !== "edition" &&
            t !== "editions" &&
            !IDENTITY_FUNCTION_WORDS.has(t),
        );
      }
      const compact = parts.join("");
      return compact.length > 2 ? [compact] : [];
    },
  ),
);

/** Platform noise from the video-game platform registry. */
export const IDENTITY_PLATFORM_NOISE_TOKENS: ReadonlySet<string> = new Set([
  ...VIDEO_GAME_PLATFORM_TOKEN_TERMS.map((t) => t.toLowerCase()),
  ...VIDEO_GAME_PLATFORM_TERMS.flatMap((term) => {
    const parts = term.split(/\s+/).filter(Boolean);
    const compact = parts.join("");
    return parts.length === 1 ? parts : compact ? [compact] : [];
  }),
]);

/**
 * Volume / issue markers — closed taxonomy mirrored from
 * `VOLUME_KEYWORD_PATTERN` (+ short forms n/no/nr/ed used in title streams).
 */
export const IDENTITY_VOLUME_STOP_WORDS: ReadonlySet<string> = new Set([
  ...VOLUME_KEYWORD_PATTERN.replace(/^\(\?:/, "")
    .replace(/\)$/, "")
    .split("|")
    .flatMap((alt) => {
      if (alt === "vol(?:ume)?") return ["vol", "volume", "volumes"];
      if (alt === "tome") return ["tome", "tomes"];
      if (alt === "numero") return ["numero", "numeros"];
      if (alt === "chapitre") return ["chapitre", "chapter"];
      if (alt === "partie") return ["partie", "part"];
      return [alt];
    }),
  "n",
  "no",
  "nr",
  "num",
  "ed",
  "edition",
  "editions",
]);

/**
 * Listing tokens that do not change which product is meant (DLC / connectors).
 * Do not include conjunctions ("and" / "et"): they sit inside franchise names.
 * Platforms come from the registry via `IDENTITY_PLATFORM_NOISE_TOKENS`.
 */
export const IDENTITY_NEUTRAL_LISTING_TOKENS: ReadonlySet<string> = new Set([
  "dlc",
  "expansion",
  "addon",
  "season",
  "pass",
  "sur",
  "on",
  "for",
]);

/**
 * Locale / listing-art packaging (not franchise product lines).
 * Region atoms from listingTerms; language names + art tokens stay closed.
 */
const IDENTITY_LANGUAGE_NAME_TOKENS = [
  "japanese",
  "japonais",
  "english",
  "anglais",
  "francais",
  "french",
  "german",
  "deutsch",
  "italian",
  "spanish",
  "korean",
  "chinese",
] as const;

const IDENTITY_ART_PACKAGING_TOKENS = [
  "multi",
  "asia",
  "visuel",
  "produit",
  "cover",
  "artwork",
  "artbook",
  "screenshot",
  "screen",
] as const;

export const IDENTITY_LISTING_PACKAGING_NOISE: ReadonlySet<string> = new Set([
  ...LISTING_REGION_TERMS.map((term) => term.toLowerCase()),
  ...IDENTITY_LANGUAGE_NAME_TOKENS,
  ...IDENTITY_ART_PACKAGING_TOKENS,
  ...LISTING_DISCARD_PACKAGING_NOUNS.filter((term) => !/\s/.test(term)).map(
    (term) => term.toLowerCase(),
  ),
]);

export function isIdentityEditionPackagingToken(token: string): boolean {
  return IDENTITY_EDITION_PACKAGING_TOKENS.has(token.toLowerCase());
}

export function isIdentityFunctionWord(token: string): boolean {
  return IDENTITY_FUNCTION_WORDS.has(token.toLowerCase());
}

/**
 * Bare media category nouns from listing taxonomies (`LISTING_NOISE_TERMS` +
 * lot plurals). Kept as a small IDENTITY set so GENERIC can derive them
 * without duplicating literals.
 */
const MEDIA_CATEGORY_TOKEN_ALLOW = new Set(["jeu", "game", "jeux", "games"]);

/**
 * The qualifier half of "video game" / "jeu vidéo" ("vidéo" normalizes here
 * once accents are stripped). It has no entry in the listing taxonomies
 * because it must NOT be stripped out of titles — only discounted as a
 * distinctive token — so it is declared here, once, instead of being patched
 * into each comparison site.
 */
const MEDIA_CATEGORY_QUALIFIER_TOKENS = ["video", "videos"] as const;

export const IDENTITY_MEDIA_CATEGORY_TOKENS: ReadonlySet<string> = new Set([
  ...[...LISTING_NOISE_TERMS, ...LISTING_LOT_PLURAL_GAME_NOUNS]
    .map((term) => term.toLowerCase())
    .filter((term) => MEDIA_CATEGORY_TOKEN_ALLOW.has(term)),
  ...MEDIA_CATEGORY_QUALIFIER_TOKENS,
]);

/**
 * Packaging atoms already present in IDENTITY taxonomies — re-exported so
 * evidence / ScreenScraper cold paths keep dropping them without scanning
 * the larger edition / region sets.
 */
function identityBackedGenericPackagingTokens(): string[] {
  const tokens: string[] = [];
  if (
    IDENTITY_EDITION_PACKAGING_TOKENS.has("edition") ||
    IDENTITY_VOLUME_STOP_WORDS.has("edition")
  ) {
    tokens.push("edition");
  }
  if (
    IDENTITY_EDITION_PACKAGING_TOKENS.has("editions") ||
    IDENTITY_VOLUME_STOP_WORDS.has("editions")
  ) {
    tokens.push("editions");
  }
  if (IDENTITY_LISTING_PACKAGING_NOISE.has("version")) {
    tokens.push("version");
  }
  return tokens;
}

/**
 * Stoplist for “distinctive” title tokens — function words + IDENTITY-backed
 * media category + packaging atoms.
 * Shared by evidence + ScreenScraper (lives here to avoid provider↔evidence cycles).
 */
export const GENERIC_TITLE_TOKENS: ReadonlySet<string> = new Set([
  ...IDENTITY_FUNCTION_WORDS,
  ...IDENTITY_MEDIA_CATEGORY_TOKENS,
  ...identityBackedGenericPackagingTokens(),
]);

export function isIdentityPlatformNoiseToken(token: string): boolean {
  return IDENTITY_PLATFORM_NOISE_TOKENS.has(token.toLowerCase());
}

export function isIdentityVolumeStopWord(token: string): boolean {
  return IDENTITY_VOLUME_STOP_WORDS.has(token.toLowerCase());
}

export function isIdentityNeutralListingToken(token: string): boolean {
  const lower = token.toLowerCase();
  return (
    IDENTITY_NEUTRAL_LISTING_TOKENS.has(lower) ||
    IDENTITY_PLATFORM_NOISE_TOKENS.has(lower)
  );
}

export function isIdentityListingPackagingNoise(token: string): boolean {
  return IDENTITY_LISTING_PACKAGING_NOISE.has(token.toLowerCase());
}

/**
 * Catalog chrome on hardware SKUs (PriceCharting "OLED Model", "Wireless
 * Controller") — not franchise identity. Only applied when shelfType is
 * hardware so game titles keep words like "Model" / "System".
 */
export const HARDWARE_CATALOG_CHROME_TOKENS: ReadonlySet<string> = new Set([
  "model",
  "modele",
  "console",
  "consoles",
  "system",
  "systems",
  "hardware",
  "wireless",
  "peripherique",
  "peripheriques",
  "accessoire",
  "accessoires",
  // Bundle packaging on console SKUs ("NES Deluxe Set", "Xbox 360 Elite").
  "set",
  "deluxe",
  "elite",
  // Default optical-media console SKU chrome ("PS5 Console Disc Version").
  // "Digital" stays identity so Digital Edition ≠ bare disc console.
  "disc",
  "disk",
  // Manufacturer prefix on catalog rows ("Sony PlayStation 4 Pro…",
  // "Nintendo GameCube" ↔ PC "Black Gamecube System" without the brand).
  "sony",
  "microsoft",
  "nintendo",
  "sega",
  "atari",
  // Form-factor tokens are gated by hardwareFormFactorConflict (not bilateral
  // chrome): bare Vita must not accept Vita Slim, but Slim Rose ↔ Slim Pink OK.
  // Default finish SKUs (FR/EN folded via hardwareFinishCanonical).
  "black",
  "noir",
  "noire",
  "white",
  "blanc",
  "blanche",
  "silver",
  "argent",
  "argente",
  "argentee",
  "gray",
  "grey",
  "gris",
  "grise",
  "blue",
  "bleu",
  "bleue",
  "pink",
  "rose",
  "jet",
  // Finish material qualifiers — not distinct SKUs ("Satin Silver" ≡ Silver).
  "satin",
  "matte",
  "mat",
  "glossy",
  "gloss",
]);

/**
 * Token → finish id (FR/EN folded within a family member).
 * Cross-member synonyms (gris↔silver) live in HARDWARE_FINISH_SYNONYM_FAMILIES —
 * not a single "translation" target.
 */
const HARDWARE_FINISH_CANONICAL: Readonly<Record<string, string>> = {
  black: "black",
  noir: "black",
  noire: "black",
  jet: "black",
  white: "white",
  blanc: "white",
  blanche: "white",
  silver: "silver",
  argent: "silver",
  argente: "silver",
  argentee: "silver",
  gray: "gray",
  grey: "gray",
  gris: "gray",
  grise: "gray",
  blue: "blue",
  bleu: "blue",
  bleue: "blue",
  pink: "pink",
  rose: "pink",
};

/**
 * Synonym families for matching + catalog seeks.
 * Retail labels the same metallic SKU as FR "gris", EN "Gray", or PC "Silver".
 * `enSeek` = EN spellings to try (preference order); members share conflict identity.
 */
const HARDWARE_FINISH_SYNONYM_FAMILIES: ReadonlyArray<{
  members: readonly string[];
  enSeek: readonly string[];
}> = [
  { members: ["black"], enSeek: ["Black"] },
  { members: ["white"], enSeek: ["White"] },
  { members: ["silver", "gray"], enSeek: ["Silver", "Gray"] },
  { members: ["blue"], enSeek: ["Blue"] },
  { members: ["pink"], enSeek: ["Pink"] },
];

const HARDWARE_FINISH_FAMILY_BY_MEMBER: ReadonlyMap<
  string,
  (typeof HARDWARE_FINISH_SYNONYM_FAMILIES)[number]
> = (() => {
  const map = new Map<
    string,
    (typeof HARDWARE_FINISH_SYNONYM_FAMILIES)[number]
  >();
  for (const family of HARDWARE_FINISH_SYNONYM_FAMILIES) {
    for (const member of family.members) map.set(member, family);
  }
  return map;
})();

function hardwareFinishFamily(canonical: string) {
  return HARDWARE_FINISH_FAMILY_BY_MEMBER.get(canonical) ?? null;
}

/** True when two finish ids are the same synonym family (gris ≡ silver). */
export function hardwareFinishIdsCompatible(
  left: string,
  right: string,
): boolean {
  if (left === right) return true;
  const family = hardwareFinishFamily(left);
  return Boolean(family?.members.includes(right));
}

/** EN catalog spellings to seek for a finish id (synonym expansion). */
export function hardwareFinishEnSeekSpellings(canonical: string): string[] {
  const family = hardwareFinishFamily(canonical);
  if (family) return [...family.enSeek];
  return [];
}

/** Lowercase EN finish token for PriceCharting product slugs (`white-…`). */
export function hardwareFinishEnSlugToken(token: string): string | null {
  const spellings = hardwareFinishEnSlugTokens(token);
  return spellings[0] ?? null;
}

/** All synonym EN slug tokens for finish reorder variants (`gray` + `silver`). */
export function hardwareFinishEnSlugTokens(token: string): string[] {
  const canonical = hardwareFinishCanonical(token);
  if (!canonical) return [];
  return hardwareFinishEnSeekSpellings(canonical).map((spelling) =>
    spelling.toLowerCase(),
  );
}

/** Finish material qualifiers stripped as chrome ("Satin Silver"). */
const HARDWARE_FINISH_QUALIFIER_TOKENS: ReadonlySet<string> = new Set([
  "satin",
  "matte",
  "mat",
  "glossy",
  "gloss",
]);

function normalizeHardwareFinishToken(token: string): string {
  return foldDiacritics(token)
    .replace(/^[\[\(\{]+|[\]\)\}]+$/g, "")
    .toLowerCase();
}

/** Split a hardware title into tokens (brackets/parens become separators). */
function hardwareTitleTokens(title: string): string[] {
  return normalizeForTokens(title)
    .replace(/[\[\](){}]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

/** Canonical finish for a single token, if it belongs to the default family. */
export function hardwareFinishCanonical(token: string): string | null {
  return HARDWARE_FINISH_CANONICAL[normalizeHardwareFinishToken(token)] ?? null;
}

export function isHardwareFinishQualifierToken(token: string): boolean {
  return HARDWARE_FINISH_QUALIFIER_TOKENS.has(
    normalizeHardwareFinishToken(token),
  );
}

/** Canonical finishes present in a title ("white", "black"). */
export function hardwareFinishColors(title: string): string[] {
  const found = new Set<string>();
  for (const token of hardwareTitleTokens(title)) {
    const canonical = hardwareFinishCanonical(token);
    if (canonical) found.add(canonical);
  }
  return [...found];
}

/**
 * Request names a finish the candidate lacks or contradicts (Blanche ↛ Black).
 * Synonym families do not conflict (Gris ↔ Silver). Candidate-only finish stays
 * allowed (bare "Wii" ↔ "Wii Console White").
 */
export function hardwareFinishConflict(
  requestTitle: string,
  candidateTitle: string,
): boolean {
  const requested = hardwareFinishColors(requestTitle);
  if (requested.length === 0) return false;
  const candidate = hardwareFinishColors(candidateTitle);
  if (candidate.length === 0) return true;
  return !requested.every((finish) =>
    candidate.some((other) => hardwareFinishIdsCompatible(finish, other)),
  );
}

/**
 * Finish tokens → EN catalog spellings for seeks.
 * Emits every synonym spelling (Gris → Gray + Silver), not a single translation.
 */
export function expandHardwareFinishLookupTitles(title: string): string[] {
  const cleaned = title.replace(/\s+/g, " ").trim();
  if (!cleaned) return [];

  const parts = cleaned.split(/(\s+)/);
  const finishSlots: Array<{ index: number; spellings: string[] }> = [];
  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index]!;
    if (/^\s+$/.test(part)) continue;
    const canonical = hardwareFinishCanonical(part);
    if (!canonical) continue;
    const spellings = hardwareFinishEnSeekSpellings(canonical);
    if (spellings.length === 0) continue;
    finishSlots.push({ index, spellings });
  }
  if (finishSlots.length === 0) return [];

  // Cartesian product over finish slots (usually one finish on console SKUs).
  let variants: string[][] = [parts.map((part) => part)];
  for (const slot of finishSlots) {
    const next: string[][] = [];
    for (const base of variants) {
      for (const spelling of slot.spellings) {
        const copy = [...base];
        copy[slot.index] = spelling;
        next.push(copy);
      }
    }
    variants = next;
  }

  const out = new Set<string>();
  for (const variantParts of variants) {
    const trimmed = variantParts.join("").replace(/\s+/g, " ").trim();
    if (trimmed && trimmed !== cleaned) out.add(trimmed);
  }
  return [...out];
}

/**
 * PAL often ends with the finish ("Wii Console White") while NTSC leads with it
 * ("White Nintendo Wii System"). Emit finish-front System/Console seeks.
 */
export function expandHardwareFinishFrontTitles(title: string): string[] {
  const cleaned = title.replace(/\s+/g, " ").trim();
  if (!cleaned) return [];

  const tokens = cleaned.split(/\s+/);
  let finishIndex = -1;
  let canonical: string | null = null;
  for (let index = 0; index < tokens.length; index++) {
    const finish = hardwareFinishCanonical(tokens[index]!);
    if (!finish) continue;
    finishIndex = index;
    canonical = finish;
    break;
  }
  if (finishIndex < 0 || !canonical) return [];

  const enFinishes = hardwareFinishEnSeekSpellings(canonical);
  if (enFinishes.length === 0) return [];

  const rest = tokens
    .filter((_, index) => index !== finishIndex)
    .filter((token) => !/^(console|system|consoles|systems)$/i.test(token));
  if (rest.length === 0) return [];

  const base = rest.join(" ");
  const variants = new Set<string>();
  for (const enFinish of enFinishes) {
    variants.add(`${enFinish} ${base} System`);
    variants.add(`${enFinish} ${base} Console`);
    // NTSC Wii rows are "White Nintendo Wii System" — only inject for Nintendo
    // platforms (never "Silver Nintendo PlayStation 2").
    const platformKey = detectVideoGamePlatformKey(base);
    if (
      platformKey &&
      !/\bnintendo\b/i.test(base) &&
      !/^(ps|psp|vita|xbox)/i.test(platformKey)
    ) {
      variants.add(`${enFinish} Nintendo ${base} System`);
    }
  }
  variants.delete(cleaned);
  return [...variants];
}

/** Form-factor family on console SKUs (slim/lite fold together). */
const HARDWARE_FORM_FACTOR_CANONICAL: Readonly<Record<string, string>> = {
  slim: "slim",
  lite: "slim",
};

/** Canonical form factors present in a title ("slim", "super-slim"). */
export function hardwareFormFactors(title: string): string[] {
  const normalized = normalizeForTokens(title);
  if (!normalized) return [];
  const found = new Set<string>();
  if (/\bsuper\s+slim\b/.test(normalized)) {
    found.add("super-slim");
    return [...found];
  }
  for (const token of hardwareTitleTokens(title)) {
    const canonical =
      HARDWARE_FORM_FACTOR_CANONICAL[normalizeHardwareFinishToken(token)];
    if (canonical) found.add(canonical);
  }
  return [...found];
}

/**
 * Form-factor gate (asymmetric vs capacity):
 * - Bare request ↛ Slim candidate (Vita bare ≠ Vita Slim).
 * - Request Slim + candidate without Slim stays allowed (PSP-3004 Vibrant Blue).
 * - Both sides naming a factor must agree.
 * - Exception: "PSOne" / "PS One" is the commercial slim redesign of PS1 —
 *   PriceCharting indexes it as "PSOne Slim System", so candidate-only Slim
 *   is catalog chrome, not a distinct SKU.
 */
export function hardwareRequestImpliesCatalogSlimChrome(
  title: string,
): boolean {
  const core = normalizeForTokens(title)
    .replace(/\b(?:console|system|systems|consoles)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return core === "psone" || core === "ps one";
}

export function hardwareFormFactorConflict(
  requestTitle: string,
  candidateTitle: string,
): boolean {
  const requested = hardwareFormFactors(requestTitle);
  const candidate = hardwareFormFactors(candidateTitle);
  if (requested.length === 0 && candidate.length === 0) return false;
  // Candidate-only form factor is identity the request never asked for —
  // except PSOne ↔ "… Slim …" (redesign name already implies slim).
  if (requested.length === 0 && candidate.length > 0) {
    if (
      candidate.length === 1 &&
      candidate[0] === "slim" &&
      hardwareRequestImpliesCatalogSlimChrome(requestTitle)
    ) {
      return false;
    }
    return true;
  }
  // Request-only form factor may be omitted on catalog rows.
  if (requested.length > 0 && candidate.length === 0) return false;
  return (
    !requested.every((factor) => candidate.includes(factor)) ||
    !candidate.every((factor) => requested.includes(factor))
  );
}

export function isHardwareFormFactorToken(token: string): boolean {
  return Boolean(
    HARDWARE_FORM_FACTOR_CANONICAL[normalizeHardwareFinishToken(token)],
  );
}

/** Storage capacity on console SKUs ("1TB", "500GB", "1To", "512Mo"). */
const HARDWARE_CAPACITY_TOKEN_RE = /^\d+(?:tb|gb|go|to|mo|mb)$/i;

/** Glued or spaced capacities in a title ("60Go", "60 GB", "1To"). */
const HARDWARE_CAPACITY_IN_TITLE_RE = /\b(\d+)\s*(tb|to|gb|go|mo|mb)\b/gi;

function normalizeHardwareCapacityUnit(unit: string): string {
  const lower = unit.toLowerCase();
  if (lower === "go" || lower === "gb") return "gb";
  if (lower === "to" || lower === "tb") return "tb";
  if (lower === "mo" || lower === "mb") return "mb";
  return lower;
}

/** Canonical capacities present in a title ("60gb", "1tb") — FR/EN units folded. */
export function hardwareStorageCapacities(title: string): string[] {
  const normalized = normalizeForTokens(title);
  if (!normalized) return [];
  const found = new Set<string>();
  for (const match of normalized.matchAll(HARDWARE_CAPACITY_IN_TITLE_RE)) {
    const amount = match[1];
    const unit = match[2];
    if (!amount || !unit) continue;
    found.add(`${amount}${normalizeHardwareCapacityUnit(unit)}`);
  }
  return [...found];
}

/**
 * Fold FR/EN storage units in a title so product-compare tokens align
 * ("60Go" / "60 GB" → "60gb", "1To" → "1tb").
 */
export function foldHardwareCapacityUnitsInTitle(title: string): string {
  if (!title.trim()) return title;
  return title.replace(
    /(\d+)\s*(tb|to|gb|go|mo|mb)\b/gi,
    (_match, amount: string, unit: string) =>
      `${amount}${normalizeHardwareCapacityUnit(unit)}`,
  );
}

/**
 * Request names a capacity the candidate lacks or contradicts (60Go ↛ 80GB).
 * Candidate-only capacity stays allowed (bare "PS4 Pro" ↔ "… Pro 1TB").
 */
export function hardwareStorageCapacityConflict(
  requestTitle: string,
  candidateTitle: string,
): boolean {
  const requested = hardwareStorageCapacities(requestTitle);
  if (requested.length === 0) return false;
  const candidate = hardwareStorageCapacities(candidateTitle);
  if (candidate.length === 0) return true;
  return !requested.every((capacity) => candidate.includes(capacity));
}

/**
 * Controller / pad family — interchangeable on hardware shelves
 * (manette ↔ controller). Structural merch class, not product vocabulary.
 */
export const HARDWARE_CONTROLLER_FAMILY_TOKENS: ReadonlySet<string> = new Set([
  "manette",
  "manettes",
  "controller",
  "controllers",
  "gamepad",
  "gamepads",
  "joycon",
  "joycons",
]);

/**
 * Catalog SKU model digits ("PSP-3004" → 3004). Length ≥4 so platform
 * generations stay identity ("2", "360", "64").
 */
const HARDWARE_MODEL_SKU_DIGIT_RE = /^\d{4,}$/;

export function isHardwareCatalogChromeToken(token: string): boolean {
  const lower = normalizeHardwareFinishToken(token);
  if (HARDWARE_CATALOG_CHROME_TOKENS.has(lower)) return true;
  if (isHardwareFormFactorToken(lower)) return true;
  if (isHardwareFinishQualifierToken(lower)) return true;
  if (HARDWARE_MODEL_SKU_DIGIT_RE.test(lower)) return true;
  return HARDWARE_CAPACITY_TOKEN_RE.test(lower);
}

export function isHardwareControllerFamilyToken(token: string): boolean {
  return HARDWARE_CONTROLLER_FAMILY_TOKENS.has(token.toLowerCase());
}
