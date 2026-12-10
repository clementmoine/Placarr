/**
 * Similarité entre deux clés de titre déjà normalisées par la source
 * (`titleComparisonKey`, mots d'identité…) : égalité, inclusion, puis distance
 * d'édition et, au choix, part de mots communs.
 *
 * Contrairement à `metadataTitleSimilarity`, rien n'est retiré des clés : les
 * numéros de suite comptent (« mario kart 7 » n'est pas « mario kart 8 »). C'est
 * le calcul des sources qui classent une liste de résultats de recherche puis
 * retiennent le meilleur au-dessus d'un seuil (Steam, HowLongToBeat,
 * PriceCharting) ; chaque source garde ses notes, calées sur ses seuils.
 */
import { editDistance } from "@/lib/text/editDistance";

export interface ComparisonKeySimilarityOptions {
  /** Note quand une clé contient l'autre. */
  containedScore: number;
  /** Longueur minimale de la clé contenue pour mériter `containedScore`. */
  minContainedLength?: number;
  /** Compter aussi la part de mots communs (on garde le meilleur des deux). */
  tokenOverlap?: boolean;
}

export function comparisonKeySimilarity(
  a: string,
  b: string,
  options: ComparisonKeySimilarityOptions,
): number {
  if (!a || !b) return 0;
  if (a === b) return 1;

  const shorter = a.length <= b.length ? a : b;
  const longer = a.length <= b.length ? b : a;
  if (
    shorter.length >= (options.minContainedLength ?? 0) &&
    longer.includes(shorter)
  ) {
    return options.containedScore;
  }

  const distanceScore = 1 - editDistance(a, b) / Math.max(a.length, b.length);
  if (!options.tokenOverlap) return distanceScore;

  const aTokens = new Set(a.split(/\s+/));
  const bTokens = new Set(b.split(/\s+/));
  const shared = [...aTokens].filter((token) => bTokens.has(token)).length;
  const tokenScore = shared / Math.max(aTokens.size, bTokens.size);
  return Math.max(tokenScore, distanceScore);
}
