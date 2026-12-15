import { requiredTextList } from "@/lib/http/requestBody";

/** Liste d'identifiants d'un corps de requête : non vide, sans doublon. */
export function idListField(message: string) {
  return requiredTextList(message).transform((ids) => [...new Set(ids)]);
}
