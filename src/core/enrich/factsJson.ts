/**
 * Lecture des faits stockés (`metadata.facts`, JSON en base) : un seul
 * endroit pour le serveur, les routes et les pages. Déjà une liste → telle
 * quelle ; texte illisible ou autre chose qu'une liste → `[]`.
 */
import type { MetadataFact } from "@/types/metadataProvider";

export function parseMetadataFactsJson<T = MetadataFact>(raw: unknown): T[] {
  if (Array.isArray(raw)) return raw as T[];
  if (typeof raw !== "string" || !raw.trim()) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

/** Valeurs des faits `aliases` (« A · B | C ») : une par nom. */
export function aliasValuesFromFacts(
  facts: Array<{ kind?: string; value?: string | null }> | null | undefined,
): string[] {
  if (!facts?.length) return [];
  return facts.flatMap((fact) => {
    if (fact.kind !== "aliases" || !fact.value?.trim()) return [];
    return fact.value
      .split(/[·•|/]/)
      .map((part) => part.trim())
      .filter(Boolean);
  });
}
