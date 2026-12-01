/**
 * Texte issu de pages HTML : un seul décodage des entités pour toute l'app
 * (bibliothèque `html-entities` : toutes les entités nommées et numériques,
 * sans double décodage). L'espace insécable devient un espace ordinaire.
 */
import { decode } from "html-entities";

export function decodeHtmlEntities(raw: string): string {
  return decode(raw).replace(/ /g, " ");
}

/** Entités décodées, espaces regroupés, bords rognés (libellés, titres). */
export function decodeHtmlLine(raw: string): string {
  return decodeHtmlEntities(raw).replace(/\s+/g, " ").trim();
}
