/**
 * Texte sans accents (« Pokémon » → « Pokemon »). Le seul endroit qui écrit
 * cette règle : chaque comparaison, recherche ou clé de texte l'utilise.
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
 * Clé de comparaison d'un titre : formes de compatibilité dépliées (pleine
 * chasse → ASCII), toutes les marques retirées (accents, dakuten),
 * minuscules, tout ce qui n'est ni lettre ni chiffre → un espace.
 */
export function textMatchKey(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function titleComparisonKey(value: string): string {
  return foldDiacritics(value)
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
