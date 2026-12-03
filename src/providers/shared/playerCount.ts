/**
 * Nombre de joueurs tel que l'affichent les bases de jeux (« 1-4 Players »,
 * « 2 à 4 joueurs », « 4+ ») ramené à « 1-4 » / « 4 ». Une forme inconnue est
 * gardée telle quelle (espaces resserrés), jamais devinée.
 */
export function normalizePlayerCountText(value?: string | null): string | null {
  const raw = value?.trim();
  if (!raw) return null;

  const cleaned = raw
    .replace(/\b(players?|joueurs?)\b/gi, "")
    .replace(/\s*(?:to|à)\s*/gi, "-")
    .replace(/\s*[-–—]\s*/g, "-")
    .replace(/\s+/g, " ")
    .trim();

  const range = cleaned.match(/^(\d+)\s*-\s*(\d+)\+?$/);
  if (range) return `${range[1]}-${range[2]}`;

  const single = cleaned.match(/^(\d+)\+?$/);
  if (single) return single[1];

  return raw.replace(/\s+/g, " ");
}
