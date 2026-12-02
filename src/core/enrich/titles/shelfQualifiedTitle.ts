/**
 * Le nom d'étagère comme contexte du titre : une série (« Unlock! »), un format
 * (« Blu-ray »), une ligne (« Mangas »). Un seul endroit pour savoir s'il est
 * déjà dans le titre et pour former le titre qualifié — que la recherche envoie
 * aux sources et que la fusion accepte comme nom de l'objet (une boutique
 * titre « Unlock! Short Adventures : … » ce que l'étagère « Unlock! » range
 * sous « Short Adventures : … »).
 */
import { distinctiveTitleTokens } from "@/core/enrich/titles/displayScore";
import { titleTokenPresentInSet } from "@/core/enrich/titles/tokenEquivalents";

/** Chaque mot distinctif de l'étagère est déjà dans le titre (pluriel compris). */
export function shelfAlreadyInTitle(shelfName: string, title: string): boolean {
  const shelfTokens = distinctiveTitleTokens(shelfName);
  if (shelfTokens.length === 0) return false;
  const titleTokens = new Set(distinctiveTitleTokens(title));
  if (
    shelfTokens.every((token) => titleTokenPresentInSet(token, titleTokens))
  ) {
    return true;
  }
  const normalized = shelfName.trim().toLowerCase();
  return (
    normalized.endsWith("s") &&
    normalized.length > 4 &&
    titleTokens.has(normalized.slice(0, -1))
  );
}

/** « <étagère> <titre> » quand l'étagère ajoute du contexte, sinon `null`. */
export function shelfQualifiedTitle(
  title: string,
  shelfName?: string | null,
): string | null {
  const name = title.trim();
  const shelf = shelfName?.trim();
  if (!name || !shelf || shelfAlreadyInTitle(shelf, name)) return null;
  return `${shelf} ${name}`;
}

/**
 * Les deux places de l'étagère autour du titre : devant pour une série
 * (« Unlock! Short Adventures… »), derrière pour un format (« Là-haut
 * Blu-ray »). Noms acceptés à l'alignement, pas des requêtes.
 */
export function shelfQualifiedTitles(
  title: string,
  shelfName?: string | null,
): string[] {
  const prefixed = shelfQualifiedTitle(title, shelfName);
  if (!prefixed) return [];
  return [prefixed, `${title.trim()} ${shelfName!.trim()}`];
}
