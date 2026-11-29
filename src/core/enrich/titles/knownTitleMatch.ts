/**
 * Choisir un résultat de recherche par titre en le comparant à **tous les
 * titres déjà connus de l'objet** (titre demandé + alias / titres régionaux que
 * d'autres sources ont mis dans le `MatchContext`), pas seulement à la requête.
 *
 * Pourquoi : un catalogue anglophone cherché avec un titre français ne renvoie
 * que des noms anglais. Comparés lettre à lettre au titre français, les
 * épisodes d'une même série se ressemblent tous (« Professor Layton and the… »)
 * et le meilleur score devient un hasard : un épisode voisin passait le seuil
 * et le bon non. Comparé au titre anglais déjà connu, le bon résultat est
 * exact. Rien n'est nommé ici : les titres viennent des données.
 */
import { metadataTitleSimilarity } from "@/core/enrich/titles/titleSimilarity";
import { METADATA_TITLE_ALIGN_FLOOR } from "@/core/enrich/titles/identityThresholds";
import { isMetadataTitleAligned } from "@/core/enrich/titles/metadataTitleAlign";

function uniqueTitles(
  titles: readonly (string | null | undefined)[],
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of titles) {
    const title = raw?.trim();
    if (!title) continue;
    const key = title.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(title);
  }
  return out;
}

/** Meilleure similarité entre un nom candidat et l'un des titres connus. */
export function bestKnownTitleSimilarity(
  candidateName: string,
  knownTitles: readonly string[],
): number {
  let best = 0;
  for (const title of knownTitles) {
    const score = metadataTitleSimilarity(title, candidateName);
    if (score > best) best = score;
  }
  return best;
}

/**
 * Le résultat aligné (juge d'identité du cœur) sur au moins un titre connu, et
 * le plus proche de l'un d'eux. `null` si aucun ne s'aligne.
 */
export function pickBestKnownTitleMatch<T>(
  hits: readonly T[],
  nameOf: (hit: T) => string | null | undefined,
  knownTitles: readonly (string | null | undefined)[],
  options?: {
    floor?: number;
    /** Départage deux résultats de même score (ex. préférer un « vérifié »). */
    preferOnTie?: (a: T, b: T) => number;
  },
): T | null {
  const titles = uniqueTitles(knownTitles);
  if (titles.length === 0 || hits.length === 0) return null;
  const floor = options?.floor ?? METADATA_TITLE_ALIGN_FLOOR;

  let best: { hit: T; score: number } | null = null;
  for (const hit of hits) {
    const name = nameOf(hit)?.trim();
    if (!name) continue;
    if (!isMetadataTitleAligned({ title: name }, titles, floor)) continue;
    const score = bestKnownTitleSimilarity(name, titles);
    if (
      !best ||
      score > best.score ||
      (score === best.score && (options?.preferOnTie?.(hit, best.hit) ?? 0) < 0)
    ) {
      best = { hit, score };
    }
  }
  return best?.hit ?? null;
}
