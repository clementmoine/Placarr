/** Liste d'identifiants reçue d'une requête : chaînes non vides, sans doublon. */
export function parseIdList(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const ids = Array.from(
    new Set(
      value
        .map((entry) => (typeof entry === "string" ? entry.trim() : ""))
        .filter(Boolean),
    ),
  );
  return ids.length > 0 ? ids : null;
}
