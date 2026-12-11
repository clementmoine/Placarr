import { intlLocale } from "@/core/locale/intl";

/** Montant en centimes → euros affichés dans la locale de l'utilisateur. */
export function formatEuroCents(
  cents: number,
  locale: string,
  opts: {
    /** 12,00 € → 12 € (les centimes ne s'affichent que s'ils existent). */
    trimRoundCents?: boolean;
    /** Arrondi à l'euro près (cartes de synthèse). */
    wholeEuros?: boolean;
  } = {},
): string {
  const dropCents =
    opts.wholeEuros || (opts.trimRoundCents && cents % 100 === 0);
  return new Intl.NumberFormat(intlLocale(locale), {
    style: "currency",
    currency: "EUR",
    ...(dropCents ? { maximumFractionDigits: 0 } : {}),
  }).format(cents / 100);
}
