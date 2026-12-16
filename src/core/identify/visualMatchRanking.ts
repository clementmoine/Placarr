/**
 * Classement commun aux recherches visuelles (signaux ou embeddings, cartes ou
 * produits) : plus proche d'abord, clé d'objet pour départager.
 */
type RankedMatch = { distance: number; ambiguous?: boolean };

export function byDistanceThenKey<
  Key extends string,
  Match extends RankedMatch & Record<Key, string>,
>(keyField: Key): (a: Match, b: Match) => number {
  return (a, b) =>
    a.distance - b.distance || a[keyField].localeCompare(b[keyField]);
}

/**
 * Garde les `limit` premiers d'une liste triée ; #1 et #2 trop proches → tous
 * marqués `ambiguous`, l'appelant s'abstient plutôt que de deviner.
 */
export function topWithAmbiguity<Match extends RankedMatch>(
  sorted: readonly Match[],
  limit: number,
  minMargin: number,
): Match[] {
  const top = sorted.slice(0, limit);
  if (top.length >= 2 && top[1]!.distance - top[0]!.distance < minMargin) {
    return top.map((row) => ({ ...row, ambiguous: true }));
  }
  return top;
}
