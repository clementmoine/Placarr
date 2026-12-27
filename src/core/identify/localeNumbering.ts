/**
 * Un même numéro peut nommer deux cartes selon la langue : le japonais
 * `neo4-107` est un Dresseur, l'anglais `neo4-107` Dracaufeu brillant. Le pack
 * déclare les langues qui ont leur propre numérotation
 * (`CataloguePackInfo.ownNumberingLocales`) ; rien ne passe de l'une à l'autre.
 */
export function sharesCardNumbers(
  ownNumbering: readonly string[] | null | undefined,
  langA: string,
  langB: string,
): boolean {
  const a = langA.trim().toLowerCase();
  const b = langB.trim().toLowerCase();
  if (a === b || !ownNumbering?.length) return true;
  return !ownNumbering.includes(a) && !ownNumbering.includes(b);
}
