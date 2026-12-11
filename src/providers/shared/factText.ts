/**
 * Compteur écrit dans le texte d'un fait de source (« 1 234 avis ») : le
 * texte des faits est en français et persisté tel quel, donc forme fixe
 * (comme `euroFactText` pour les prix), pas la langue de l'utilisateur.
 */
const COUNT_FORMAT = new Intl.NumberFormat("fr-FR");

export function countFactText(value: number): string {
  return COUNT_FORMAT.format(value);
}
