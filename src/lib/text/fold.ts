/** Use the straight apostrophe in titles and their comparison keys. */
export function normalizeApostrophes(value: string): string {
  return value.replace(/[‘’]/g, "'");
}

/**
 * Accent folding used by existing text indices and keys. For title matching,
 * use {@link textMatchKey} so marks from other scripts remain significant.
 */
export function foldDiacritics(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

/**
 * Forme de recherche d'un texte : sans accents, en minuscules, ponctuation
 * remplacée par des espaces, espaces regroupés (index plein texte, clés).
 */
export function searchableText(value: string): string {
  return foldDiacritics(value)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Retire **toutes** les marques combinantes (`\p{M}`), pas seulement les
 * accents latins : les dakuten japonais tombent aussi (« が » → « か »).
 * Distinct de {@link foldDiacritics} : à réserver aux clés qui doivent
 * ignorer ces marques.
 */
export function foldMarks(value: string): string {
  return value.normalize("NFD").replace(/\p{M}/gu, "");
}

/**
 * {@link foldMarks} après décomposition de compatibilité (NFKD) : ligatures
 * (« ﬁ » → « fi »), pleine chasse, exposants (« ² » → « 2 ») tombent aussi.
 * Pour les slugs et les clés qui ne gardent que `[a-z0-9]`.
 */
export function foldCompatMarks(value: string): string {
  return value.normalize("NFKD").replace(/\p{M}/gu, "");
}

/** Remove Latin accents while retaining marks that are part of other scripts. */
export function foldLatinDiacritics(value: string): string {
  return value
    .normalize("NFD")
    .replace(/(\p{Script=Latin})\p{M}+/gu, "$1")
    .normalize("NFC");
}

/** Title equality across case, Latin accents, punctuation and width variants. */
export function textMatchKey(value: string | null | undefined): string {
  const normalized = foldLatinDiacritics(
    (value ?? "").normalize("NFKC"),
  ).toLowerCase();
  return normalized.match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*/gu)?.join(" ") ?? "";
}

/** Registered/trademark/copyright marks — decorative in catalog titles, noisy for search. */
export function stripLegalMarkSymbols(name: string): string {
  return name
    .replace(/[\u00AE\u2122\u00A9\u2120\u2117]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Some catalogue comparisons also equate the ampersand and English “and”. */
export function titleComparisonKey(value: string): string {
  return textMatchKey(stripLegalMarkSymbols(value).replace(/[&＆]/g, " and "));
}
