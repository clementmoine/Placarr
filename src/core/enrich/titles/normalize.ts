import { foldDiacritics, normalizeApostrophes } from "@/lib/text/fold";
/**
 * Shared diacritic-stripped lowercase form for title tokenization.
 * Leaf under enrich/titles so identify + enrich can share without cycles
 * (displayScore must not import identify/titleUtils).
 */
export function normalizeForTokens(s: string): string {
  return normalizeApostrophes(foldDiacritics(s)).toLowerCase();
}

/** Substring match ignoring case, accents, and apostrophe style. */
export function includesFolded(haystack: string, needle: string): boolean {
  const n = normalizeForTokens(needle);
  if (!n) return true;
  return normalizeForTokens(haystack).includes(n);
}

/**
 * Some catalogs (notably ScreenScraper FR noms) store subtitle separators as
 * "Main ? Subtitle" because `:` is awkward in filenames. Real interrogative
 * titles keep a trailing `?` — leave those alone.
 */
export function repairCatalogColonSubstitute(title: string): string {
  const trimmed = title.replace(/\s+/g, " ").trim();
  if (!trimmed) return title;
  if ((trimmed.match(/\?/g) || []).length !== 1) return title;
  if (/\?\s*$/.test(trimmed)) return title;
  if (!/\s\?\s/.test(trimmed)) return title;
  return trimmed.replace(/\s\?\s/, " : ");
}

/**
 * Titre propre d'une notice bibliographique « Titre / auteur / éditeur,
 * année » (mention de responsabilité, norme ISBD) : tout ce qui suit le
 * premier « / » entouré d'espaces n'est pas le titre. Une barre collée
 * (« Fate/stay night », « AC/DC ») fait partie du titre et reste.
 */
export function stripStatementOfResponsibility(title: string): string {
  const trimmed = title.trim();
  const cut = trimmed.split(/\s+\/\s+/u)[0]?.trim();
  return cut || trimmed;
}
