/**
 * Langue de l'app → locale `Intl`, un seul endroit. Avant, chaque écran la
 * traduisait à sa façon (`fr-FR` / `en-US` dans l'admin, `fr-FR` / `en-GB`
 * ailleurs, `fr` / `en` tel quel) : en anglais, une même date sortait au
 * format américain ici, britannique là. L'app compte en euros : l'anglais est
 * britannique (`en-GB`), le français celui de France.
 */
export type IntlLocale = "fr-FR" | "en-GB";

export function intlLocale(locale: string | null | undefined): IntlLocale {
  return locale?.toLowerCase().startsWith("en") ? "en-GB" : "fr-FR";
}

const DATE_DEFAULT: Intl.DateTimeFormatOptions = {
  year: "numeric",
  month: "long",
  day: "numeric",
};

/** Date affichée (« 11 décembre 2026 » par défaut) ; `null` si illisible. */
export function formatAppDate(
  value: Date | string | number | null | undefined,
  locale: string | null | undefined,
  options: Intl.DateTimeFormatOptions = DATE_DEFAULT,
): string | null {
  if (value == null || value === "") return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat(intlLocale(locale), options).format(date);
}

/** Nombre affiché avec les séparateurs de milliers de la langue. */
export function formatAppNumber(
  value: number,
  locale: string | null | undefined,
  options?: Intl.NumberFormatOptions,
): string {
  return new Intl.NumberFormat(intlLocale(locale), options).format(value);
}
