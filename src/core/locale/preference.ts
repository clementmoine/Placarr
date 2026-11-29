import { scoreMetadataDisplayTitle } from "@/core/enrich/titles/displayScore";
import type { Locale } from "@/types/i18n";

/**
 * The display-region taxonomy, defined once. These are cover/edition regions in
 * the console-region convention — not ISO country codes: `wor` (worldwide /
 * textless) and `eu` have no ISO equivalent, and providers emit real ISO codes
 * on top of them (see LOCALE_REGION_ALIASES below).
 *
 * `userVisible: false` keeps a region out of the suggestions shown to a user
 * while still ranking it for internal picks.
 */
const DISPLAY_REGIONS = [
  { code: "fr", userVisible: true },
  { code: "eu", userVisible: true },
  { code: "wor", userVisible: true },
  { code: "uk", userVisible: true },
  { code: "us", userVisible: true },
  // Japanese editions carry romaji/JP titles — right to rank, wrong to suggest
  // to a FR/EN user as the product's name.
  { code: "jp", userVisible: false },
] as const;

export const LOCALE_REGION_ORDER = DISPLAY_REGIONS.map(
  (region) => region.code,
) as readonly (typeof DISPLAY_REGIONS)[number]["code"][];

/** Same set, reordered for an English UI. Pinned as a permutation by tests. */
export const LOCALE_REGION_ORDER_EN = [
  "us",
  "uk",
  "wor",
  "eu",
  "fr",
  "jp",
] as const;

/** Regions whose evidence may be surfaced as a title suggestion. */
export const USER_VISIBLE_REGIONS: ReadonlySet<string> = new Set(
  DISPLAY_REGIONS.filter((region) => region.userVisible).map(
    (region) => region.code,
  ),
);

export const LOCALE_LANGUAGE_ORDER = ["fr", "en"] as const;

export const LOCALE_LANGUAGE_ORDER_EN = ["en", "fr"] as const;

export type LocaleRegion = (typeof DISPLAY_REGIONS)[number]["code"];
export type LocaleLanguage = (typeof LOCALE_LANGUAGE_ORDER)[number];

export type LocalePreferenceOptions = {
  uiLocale?: Locale | null;
  regionOrder?: readonly LocaleRegion[];
  languageOrder?: readonly LocaleLanguage[];
};

export function regionOrderForUiLocale(
  locale?: string | null,
): readonly LocaleRegion[] {
  if (!locale) return LOCALE_REGION_ORDER;
  const normalized = locale.toLowerCase().split(/[-_]/)[0];
  if (normalized === "en") return LOCALE_REGION_ORDER_EN;
  return LOCALE_REGION_ORDER;
}

export function languageOrderForUiLocale(
  locale?: string | null,
): readonly LocaleLanguage[] {
  if (!locale) return LOCALE_LANGUAGE_ORDER;
  const normalized = locale.toLowerCase().split(/[-_]/)[0];
  if (normalized === "en") return LOCALE_LANGUAGE_ORDER_EN;
  return LOCALE_LANGUAGE_ORDER;
}

function resolveUiLocale(
  options?: LocalePreferenceOptions,
): Locale | undefined {
  return options?.uiLocale ?? undefined;
}

function resolveRegionOrder(
  options?: LocalePreferenceOptions,
): readonly LocaleRegion[] {
  if (options?.regionOrder) return options.regionOrder;
  return regionOrderForUiLocale(resolveUiLocale(options));
}

function resolveLanguageOrder(
  options?: LocalePreferenceOptions,
): readonly LocaleLanguage[] {
  if (options?.languageOrder) return options.languageOrder;
  return languageOrderForUiLocale(resolveUiLocale(options));
}

// Canonical buckets follow the console-region convention already used by the
// full-word aliases: PAL territories → eu, the Americas → us, and Japan / East
// Asia → jp. Providers (ScreenScraper especially) emit ISO 3166-1 alpha-2 short
// codes (au, sp, it, …) and continent groupings (ame, asi, oce) on top of the
// six canonical codes, so the resolver must understand those too — otherwise a
// real "au"/"sp" cover resolves to no region at all. ScreenScraper's internal
// "ss"/"cus" regions are intentionally left unmapped: they mean "no specific
// region", so an honest empty region badge is the correct outcome there.
const LOCALE_REGION_ALIASES: Record<string, LocaleRegion> = {
  // France
  france: "fr",
  fra: "fr",
  // United Kingdom
  gb: "uk",
  uk: "uk",
  "united kingdom": "uk",
  "great britain": "uk",
  england: "uk",
  // World
  world: "wor",
  global: "wor",
  // Europe / PAL territories
  eur: "eu",
  europe: "eu",
  pal: "eu",
  secam: "eu",
  oce: "eu",
  oceania: "eu",
  at: "eu",
  au: "eu",
  australia: "eu",
  be: "eu",
  bg: "eu",
  ch: "eu",
  cz: "eu",
  de: "eu",
  germany: "eu",
  dk: "eu",
  ee: "eu",
  es: "eu",
  sp: "eu",
  spain: "eu",
  fi: "eu",
  gr: "eu",
  hr: "eu",
  hu: "eu",
  ie: "eu",
  il: "eu",
  is: "eu",
  it: "eu",
  italy: "eu",
  lt: "eu",
  lu: "eu",
  lv: "eu",
  nl: "eu",
  netherlands: "eu",
  no: "eu",
  nz: "eu",
  pl: "eu",
  poland: "eu",
  pt: "eu",
  portugal: "eu",
  ro: "eu",
  rs: "eu",
  ru: "eu",
  se: "eu",
  sk: "eu",
  tr: "eu",
  ua: "eu",
  // Americas / NTSC
  ame: "us",
  usa: "us",
  "united states": "us",
  "north america": "us",
  ar: "us",
  br: "us",
  brazil: "us",
  ca: "us",
  canada: "us",
  cl: "us",
  co: "us",
  mex: "us",
  mx: "us",
  pe: "us",
  uy: "us",
  ve: "us",
  // Japan / East Asia
  asi: "jp",
  asia: "jp",
  japan: "jp",
  jpn: "jp",
  cn: "jp",
  hk: "jp",
  ko: "jp",
  kr: "jp",
  korea: "jp",
  sg: "jp",
  tw: "jp",
};

function normalizeRegionToken(region?: string | null): string {
  return (region || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function resolveLocaleRegion(
  region?: string | null,
): LocaleRegion | undefined {
  const normalized = normalizeRegionToken(region);
  if (!normalized) return undefined;

  if (LOCALE_REGION_ORDER.includes(normalized as LocaleRegion)) {
    return normalized as LocaleRegion;
  }

  return LOCALE_REGION_ALIASES[normalized];
}

/**
 * Cover attachment role from a release country (LDDb Country, CD&LP pressage)
 * plus optional marketplace hints (URL slug, listing title). Honest empty when
 * nothing resolves — do not invent "wor".
 */
export function coverRegionRoleFromReleaseSignals(
  country?: string | null,
  hints: readonly (string | null | undefined)[] = [],
): LocaleRegion | undefined {
  const announced = resolveLocaleRegion(country);
  if (announced) return announced;

  const hay = normalizeRegionToken(hints.filter(Boolean).join(" "));
  if (!hay) return undefined;

  const spacedAliases = Object.entries(LOCALE_REGION_ALIASES)
    .filter(([alias]) => alias.includes(" "))
    .sort((a, b) => b[0].length - a[0].length);
  for (const [alias, region] of spacedAliases) {
    if (hay.includes(alias)) return region;
  }

  for (const token of hay.split(/[^a-z0-9]+/).filter((t) => t.length >= 2)) {
    const region = resolveLocaleRegion(token);
    if (region) return region;
  }
  return undefined;
}

export function regionRank(
  region?: string | null,
  options?: LocalePreferenceOptions,
): number {
  const order = resolveRegionOrder(options);
  const resolved = resolveLocaleRegion(region);
  if (resolved) {
    return order.indexOf(resolved);
  }
  return order.length;
}

export function languageRank(
  language?: string | null,
  options?: LocalePreferenceOptions,
): number {
  const order = resolveLanguageOrder(options);
  const normalized = (language || "").toLowerCase().split(/[-_]/)[0];
  const index = order.indexOf(normalized as LocaleLanguage);
  return index === -1 ? order.length : index;
}

const LANGUAGE_NAME_TO_ATTACHMENT_ROLE: Record<string, string> = {
  french: "fr",
  francais: "fr",
  english: "wor",
  german: "eu",
  dutch: "eu",
  spanish: "eu",
  italian: "eu",
  portuguese: "eu",
  polish: "eu",
  hungarian: "eu",
  ukrainian: "eu",
  chinese: "jp",
  japanese: "jp",
  korean: "jp",
};

export function mapLanguageNameToAttachmentRole(
  language?: string | null,
  editionName?: string | null,
): string {
  const candidates = [language, editionName].filter(Boolean) as string[];

  for (const candidate of candidates) {
    const normalized = candidate
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();

    if (LANGUAGE_NAME_TO_ATTACHMENT_ROLE[normalized]) {
      return LANGUAGE_NAME_TO_ATTACHMENT_ROLE[normalized];
    }

    for (const [label, role] of Object.entries(
      LANGUAGE_NAME_TO_ATTACHMENT_ROLE,
    )) {
      if (normalized.includes(label)) return role;
    }
  }

  return "wor";
}

/** Face labels (LDDb/Discogs) — not release regions; ignore for locale scoring. */
const FACE_ONLY_ATTACHMENT_ROLES = new Set(["front", "back"]);

export function parseRegionFromRole(role?: string | null): string | undefined {
  if (!role) return undefined;

  const normalized = normalizeRegionToken(role);
  if (FACE_ONLY_ATTACHMENT_ROLES.has(normalized)) return undefined;

  // Compound face+region roles (`back-fr`, `disc-eu`) stay undefined here —
  // gallery labels unpack them separately; cover ranking uses plain `fr`/`us`.
  if (/[-_]/.test(normalized) && !LOCALE_REGION_ALIASES[normalized]) {
    return undefined;
  }

  return resolveLocaleRegion(normalized);
}

const LOCALE_ATTACHMENT_BONUSES = [80, 60, 30, 10, -20, -30];

export function localeBonusForAttachmentRole(
  role?: string | null,
  options?: LocalePreferenceOptions,
): number {
  // Do not fall back to raw role text (`front`) — that invented a fake region.
  const region = parseRegionFromRole(role);
  if (!region) return 0;
  const rank = regionRank(region, options);
  return rank < LOCALE_ATTACHMENT_BONUSES.length
    ? LOCALE_ATTACHMENT_BONUSES[rank]
    : 0;
}

// Orthography signal shared by inferTextLanguage and the display-title scorers:
// these diacritics mark French spelling (native FR catalog text vs. an EN import).
const FRENCH_DIACRITICS = /[éèàùçêâôîëïüû]/i;

// Scripts of the supported UI languages. A title in another script (CJK…)
// reads as foreign for these locales and is demoted at display time.
const LATIN_SCRIPT_LANGUAGES: ReadonlySet<LocaleLanguage> = new Set([
  "fr",
  "en",
]);

/** Preferred-first language for the given locale options (app default when unset). */
export function preferredLanguage(
  options?: LocalePreferenceOptions,
): LocaleLanguage {
  return resolveLanguageOrder(options)[0];
}

export type TitleLanguagePreference = {
  /** The title's inferred language is the preferred language. */
  matchesPreferredLanguage: boolean;
  /** The title carries the preferred language's native orthography (fr diacritics). */
  hasPreferredOrthography: boolean;
  /** The preferred language is Latin-script (non-Latin titles read as foreign). */
  prefersLatinScript: boolean;
};

/**
 * How well a title matches the preferred language of the locale options.
 * This is the single home of language-preference knowledge for title scoring:
 * the display scorers consume it instead of hardcoding any language.
 */
export function titleLanguagePreference(
  text: string,
  options?: LocalePreferenceOptions,
): TitleLanguagePreference {
  const preferred = preferredLanguage(options);
  return {
    matchesPreferredLanguage: inferTextLanguage(text) === preferred,
    hasPreferredOrthography: preferred === "fr" && FRENCH_DIACRITICS.test(text),
    prefersLatinScript: LATIN_SCRIPT_LANGUAGES.has(preferred),
  };
}

const FRENCH_FUNCTION_WORDS =
  /\b(le|la|les|un|une|des|du|de|en|et|pour|sur|au|aux|avec|sans|dans|jeu|jeux|film|serie|saison|episode)\b/g;
const ENGLISH_FUNCTION_WORDS =
  /\b(the|and|with|from|this|that|game|movie|series|season|episode)\b/g;

/**
 * Langue d'un texte, par **majorité** de mots-outils de chaque langue.
 *
 * Un accent seul ne décide plus : un nom propre (« Altaïr », « Pokémon »)
 * faisait passer un texte anglais pour du français. Les accents ne servent
 * qu'à départager un texte sans aucun mot-outil reconnu.
 */
export function inferTextLanguage(text: string): LocaleLanguage | "unknown" {
  if (/[¿¡]/.test(text)) return "unknown";

  const normalized = text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  const french = normalized.match(FRENCH_FUNCTION_WORDS)?.length ?? 0;
  const english = normalized.match(ENGLISH_FUNCTION_WORDS)?.length ?? 0;
  if (french > english) return "fr";
  if (english > french) return "en";
  if (french === 0 && FRENCH_DIACRITICS.test(text)) return "fr";
  return "unknown";
}

export interface LocalizedTextCandidate {
  text?: string | null;
  region?: string | null;
  language?: string | null;
  source?: string | null;
}

export interface RegionalTitleSource {
  title?: string;
  regionalTitles?: { region?: string; text: string }[];
}

export function pickBestRegionalTitle(
  sources: RegionalTitleSource[],
  options?: LocalePreferenceOptions,
): string | undefined {
  const candidates: Array<{ text: string; region?: string }> = [];

  for (const source of sources) {
    for (const regionalTitle of source.regionalTitles || []) {
      if (regionalTitle.text?.trim()) {
        candidates.push({
          text: regionalTitle.text.trim(),
          region: regionalTitle.region,
        });
      }
    }

    if (source.title?.trim()) {
      candidates.push({ text: source.title.trim() });
    }
  }

  if (candidates.length === 0) return undefined;

  return candidates.slice().sort((a, b) => {
    const regionDiff =
      regionRank(a.region, options) - regionRank(b.region, options);
    if (regionDiff !== 0) return regionDiff;
    return (
      scoreMetadataDisplayTitle(b.text, options) -
      scoreMetadataDisplayTitle(a.text, options)
    );
  })[0].text;
}

export function pickBestLocalizedDescription(
  candidates: LocalizedTextCandidate[],
  options?: LocalePreferenceOptions,
): string | undefined {
  const valid = candidates
    .filter(
      (candidate): candidate is LocalizedTextCandidate & { text: string } =>
        Boolean(candidate.text?.trim()),
    )
    .map((candidate) => ({
      text: candidate.text.trim(),
      language:
        candidate.language || inferTextLanguage(candidate.text) || undefined,
      region: candidate.region,
      source: candidate.source,
    }));

  if (valid.length === 0) return undefined;
  if (valid.length === 1) return valid[0].text;

  return valid.slice().sort((a, b) => {
    const languageDiff =
      languageRank(a.language, options) - languageRank(b.language, options);
    if (languageDiff !== 0) return languageDiff;

    const regionDiff =
      regionRank(a.region, options) - regionRank(b.region, options);
    if (regionDiff !== 0) return regionDiff;

    return b.text.length - a.text.length;
  })[0].text;
}
