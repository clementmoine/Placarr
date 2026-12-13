/**
 * Dates lues dans un texte de source (« 12 mars 2020 », « March 12, 2020 »,
 * « 12/03/2020 », « 2020-03 ») → ISO `YYYY-MM-DD` (ou la précision donnée).
 *
 * Une seule manière de faire pour toute l'app : les noms de mois viennent
 * d'`Intl` (aucune liste en dur), les calculs se font en UTC (jamais de
 * décalage d'un jour selon le fuseau), une date impossible est refusée.
 * Les horodatages ISO que l'app écrit elle-même se relisent par `Date.parse`.
 */

import { foldMarks } from "@/lib/text/fold";

type Language = "fr" | "en";

const DEFAULT_LANGUAGES: readonly Language[] = ["fr", "en"];

const INTL_LOCALE: Record<Language, string> = { fr: "fr-FR", en: "en-GB" };

type MonthNames = { long: string[]; short: string[] };

const monthNameCache = new Map<Language, MonthNames>();

/** Noms des douze mois d'une langue, tels qu'`Intl` les écrit. */
function monthNames(language: Language): MonthNames {
  const cached = monthNameCache.get(language);
  if (cached) return cached;
  const format = (month: "long" | "short") => {
    const formatter = new Intl.DateTimeFormat(INTL_LOCALE[language], {
      month,
      timeZone: "UTC",
    });
    return Array.from({ length: 12 }, (_, index) =>
      formatter.format(Date.UTC(2000, index, 1)),
    );
  };
  const names = { long: format("long"), short: format("short") };
  monthNameCache.set(language, names);
  return names;
}

function foldToken(value: string): string {
  return foldMarks(value).toLowerCase().replace(/\./g, "").trim();
}

/**
 * Numéro du mois (1–12) d'un nom long ou abrégé (« févr. », « Sept »,
 * « March »), accents et points ignorés. `null` si aucun mois ou si le
 * préfixe en désigne plusieurs (« jui »).
 */
export function monthFromName(
  token: string,
  languages: readonly Language[] = DEFAULT_LANGUAGES,
): number | null {
  const wanted = foldToken(token);
  if (wanted.length < 3 || !/^[a-z]+$/.test(wanted)) return null;
  const found = new Set<number>();
  for (const language of languages) {
    const { long, short } = monthNames(language);
    long.forEach((name, index) => {
      const longKey = foldToken(name);
      if (longKey.startsWith(wanted) || foldToken(short[index]!) === wanted) {
        found.add(index + 1);
      }
    });
  }
  return found.size === 1 ? [...found][0]! : null;
}

/** Date ISO d'une année, d'un mois et d'un jour, si la date existe. */
export function isoDate(
  year: number,
  month: number,
  day: number,
): string | undefined {
  if (![year, month, day].every(Number.isInteger)) return undefined;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return undefined;
  }
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Jours depuis le 1er janvier 1970 (UTC) d'une date ISO complète : clé de tri
 * chronologique. `null` pour une date partielle ou impossible.
 */
export function isoDayNumber(date: string | null | undefined): number | null {
  const match = date?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const [, year, month, day] = match.map(Number);
  if (!isoDate(year!, month!, day!)) return null;
  return Date.UTC(year!, month! - 1, day!) / 86_400_000;
}

/** « 12/03/2020 », « 1.3.2020 », « 01-03-2020 » (jour d'abord par défaut). */
export function parseNumericDate(
  text: string,
  order: "dmy" | "mdy" = "dmy",
): string | undefined {
  const match = text.match(/(?:^|\D)(\d{1,2})[./-](\d{1,2})[./-](\d{4})(?!\d)/);
  if (!match) return undefined;
  const a = Number(match[1]);
  const b = Number(match[2]);
  const year = Number(match[3]);
  return order === "dmy" ? isoDate(year, b, a) : isoDate(year, a, b);
}

/**
 * Date en toutes lettres : « 12 mars 2020 », « 1er août 2019 »,
 * « 5 déc. 2018 », « March 12, 2020 », « 12 Mar 2010 ». Jour, mois et
 * année sont tous requis.
 */
export function parseTextDate(
  text: string,
  languages: readonly Language[] = DEFAULT_LANGUAGES,
): string | undefined {
  const folded = foldMarks(text).toLowerCase();
  const dayFirst = folded.match(
    /(?:^|[^\d])(\d{1,2})(?:er|st|nd|rd|th)?\s+([a-z]+)\.?\s+(\d{4})(?!\d)/,
  );
  if (dayFirst) {
    const month = monthFromName(dayFirst[2]!, languages);
    if (month) {
      return isoDate(Number(dayFirst[3]), month, Number(dayFirst[1]));
    }
  }
  const monthFirst = folded.match(
    /(?:^|[^a-z])([a-z]+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})(?!\d)/,
  );
  if (monthFirst) {
    const month = monthFromName(monthFirst[1]!, languages);
    if (month) {
      return isoDate(Number(monthFirst[3]), month, Number(monthFirst[2]));
    }
  }
  return undefined;
}

/**
 * Date de sortie lue d'un texte de source. Une date ISO garde sa précision
 * (« 2020 », « 2020-03 », « 2020-03-12 », heure retirée) ; sinon forme
 * numérique jour d'abord, puis en toutes lettres.
 */
export function parseReleaseDate(
  value: string | null | undefined,
  languages: readonly Language[] = DEFAULT_LANGUAGES,
): string | undefined {
  const text = value?.trim();
  if (!text) return undefined;
  const iso = text.match(/^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?(?:[T ].*)?$/);
  if (iso) {
    const [, year, month, day] = iso;
    if (day) return isoDate(Number(year), Number(month), Number(day));
    if (month) {
      return isoDate(Number(year), Number(month), 1)
        ? `${year}-${month}`
        : undefined;
    }
    return year;
  }
  return parseNumericDate(text) ?? parseTextDate(text, languages);
}

/**
 * Noms longs des mois, en minuscules, avec et sans accents — taxonomie
 * calendaire fermée (titres de magazines « Picsou janvier 2020 »).
 */
export function calendarMonthTerms(
  languages: readonly Language[] = DEFAULT_LANGUAGES,
): string[] {
  const terms = new Set<string>();
  for (const language of languages) {
    for (const name of monthNames(language).long) {
      const lower = name.toLowerCase();
      terms.add(lower);
      terms.add(foldMarks(lower));
    }
  }
  return [...terms];
}
