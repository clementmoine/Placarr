/**
 * Même identifiant, même objet. Deux résultats de sources différentes qui
 * donnent la même valeur pour la même clé d'`externalIds` (code produit,
 * IMDb, empreinte de ROM…) parlent du même objet, même quand leurs titres
 * diffèrent (« Pippa Funnell 2 » et « Alexandra Ledermann 2 »).
 *
 * Aucune clé n'est nommée ici : chaque source écrit son propre identifiant
 * sous sa propre clé (qui ne peut donc pas coïncider avec une autre source),
 * et les espaces partagés sont ceux que plusieurs sources remplissent.
 */
type WithExternalIds = {
  externalIds?: Record<string, string | null | undefined> | null;
};

function normalizedId(value: string | null | undefined): string | null {
  const trimmed = value?.trim().toLowerCase();
  return trimmed ? trimmed : null;
}

export function sharesExternalIdentity(
  candidate: WithExternalIds,
  anchors: readonly WithExternalIds[],
): boolean {
  const ids = Object.entries(candidate.externalIds ?? {});
  if (ids.length === 0) return false;
  return anchors.some((anchor) =>
    ids.some(([key, value]) => {
      const mine = normalizedId(value);
      return mine != null && normalizedId(anchor.externalIds?.[key]) === mine;
    }),
  );
}

/**
 * Identifiants partagés qu'un résultat apporte et que le contexte ne connaît
 * pas encore. La clé propre à la source (son id d'enregistrement) n'en est
 * pas un : elle ne sert à aucune autre source.
 */
export function newSharedExternalIds(
  providerId: string,
  result: WithExternalIds,
  known: Record<string, string | null | undefined> | null | undefined,
): string[] {
  return Object.entries(result.externalIds ?? {})
    .filter(
      ([key, value]) =>
        key !== providerId &&
        normalizedId(value) != null &&
        normalizedId(known?.[key]) == null,
    )
    .map(([key]) => key);
}
