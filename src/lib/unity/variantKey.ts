/**
 * Clé d'une variante de shader Unity : ses mots-clés triés, sans ceux qui ne
 * changent pas le rendu (`_SCROLLMODE…`, `UNITY_…`, `STEREO…`). Module feuille,
 * pour ne pas tirer unityfs chez ceux qui n'en ont besoin que pour la clé.
 */
export function variantKey(keywords: string[]): string {
  return [...keywords]
    .filter(
      (k) =>
        !k.startsWith("_SCROLLMODE") &&
        !k.startsWith("UNITY_") &&
        !k.startsWith("STEREO"),
    )
    .sort()
    .join("__");
}
