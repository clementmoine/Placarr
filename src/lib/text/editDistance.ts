/**
 * Distance d'édition (Levenshtein) : le seul point d'entrée de l'app vers la
 * bibliothèque. Le rapprochement de titres passe par
 * `core/enrich/titles/titleSimilarity.ts`, qui s'appuie dessus ; une source ne
 * calcule pas sa propre ressemblance.
 */
import levenshtein from "fast-levenshtein";

/** Nombre minimal d'insertions, suppressions et substitutions de caractères. */
export function editDistance(a: string, b: string): number {
  return levenshtein.get(a, b);
}
