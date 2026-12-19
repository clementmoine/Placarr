/**
 * Corps de réponse (texte, Buffer, ArrayBuffer, vue typée) → texte.
 *
 * Les octets sont décodés dans le jeu annoncé par le site : UTF-8 par défaut,
 * `windows-1252` pour les pages servies en ISO-8859-1 (comme un navigateur,
 * qui lit ce libellé en Windows-1252 : « € », « ’ », « œ »). Un texte déjà
 * décodé (réponse du solveur de challenge) passe tel quel.
 */
export type ResponseCharset = "utf-8" | "windows-1252";

export function responseBodyText(
  data: unknown,
  charset: ResponseCharset = "utf-8",
): string {
  if (typeof data === "string") return data;
  if (data instanceof ArrayBuffer || ArrayBuffer.isView(data)) {
    return new TextDecoder(charset).decode(data);
  }
  return String(data || "");
}
