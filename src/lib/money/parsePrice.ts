/**
 * Prix en euros (texte ou nombre) → centimes. Un seul endroit qui lit un prix
 * affiché : « 12,50 € », « 12.50 », « 1 234,56 € », « 1.234,56 », 12.5.
 * Rien de lisible, ou un prix nul ou négatif → `undefined` (vide honnête).
 * `allowFree` garde 0 € quand la source l'affiche vraiment (ebook gratuit).
 */
export function parseEuroPriceCents(
  value: unknown,
  options: { allowFree?: boolean } = {},
): number | undefined {
  const accepted = (amount: number) =>
    Number.isFinite(amount) &&
    (amount > 0 || (options.allowFree === true && amount === 0));
  if (typeof value === "number") {
    return accepted(value) ? Math.round(value * 100) : undefined;
  }
  if (typeof value !== "string") return undefined;
  // Espaces (dont insécables) utilisés comme séparateurs de milliers.
  const text = value.replace(/[\s\u00a0\u202f]+/g, " ");
  const match = text.match(
    /\d{1,3}(?:[ .]\d{3})+(?:,\d{1,2})?|\d{1,3}(?:[ ,]\d{3})+(?:\.\d{1,2})?|\d+(?:[.,]\d{1,2})?/,
  );
  if (!match) return undefined;
  const raw = match[0];
  // Le dernier séparateur suivi de 1–2 chiffres est la virgule décimale.
  const decimal = raw.match(/[.,](\d{1,2})$/);
  const integerPart = (
    decimal ? raw.slice(0, -decimal[0].length) : raw
  ).replace(/[ .,]/g, "");
  const amount = Number(`${integerPart}.${decimal?.[1] ?? "0"}`);
  return accepted(amount) ? Math.round(amount * 100) : undefined;
}
