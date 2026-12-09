/**
 * Texte issu de pages HTML : un seul décodage des entités pour toute l'app
 * (bibliothèque `html-entities` : toutes les entités nommées et numériques,
 * sans double décodage). L'espace insécable devient un espace ordinaire.
 */
import { decode, type DecodeScope } from "html-entities";

export function decodeHtmlEntities(
  raw: string,
  scope: DecodeScope = "body",
): string {
  return decode(raw, { scope }).replace(/\u00a0/g, " ");
}

/** Entités décodées, espaces regroupés, bords rognés (libellés, titres). */
export function decodeHtmlLine(raw: string): string {
  return decodeHtmlEntities(raw).replace(/\s+/g, " ").trim();
}

/**
 * HTML → une ligne de texte : scripts et styles retirés, balises remplacées
 * par des espaces, entités décodées, espaces regroupés (titres, libellés).
 */
export function htmlToLine(html: string): string {
  return decodeHtmlLine(
    html
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  );
}

/**
 * HTML → texte en paragraphes (descriptions) : sauts de ligne et
 * paragraphes gardés, éléments de liste en puces, au plus une ligne vide.
 */
export function htmlToParagraphs(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(?:p|h\d)>/gi, "\n\n")
      .replace(/<li\b[^>]*>/gi, "• ")
      .replace(/<\/li>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** {@link htmlToLine} pour une valeur facultative : vide → `undefined`. */
export function cleanHtmlLine(value?: string | null): string | undefined {
  if (value == null) return undefined;
  return htmlToLine(String(value)) || undefined;
}

/** {@link htmlToParagraphs} pour une valeur facultative : vide → `undefined`. */
export function cleanHtmlParagraphs(value?: string | null): string | undefined {
  if (value == null) return undefined;
  return htmlToParagraphs(String(value)) || undefined;
}
