/**
 * Adresse du solveur anti-bot (Trawl, compatible FlareSolverr `/v1`).
 *
 * Seul lecteur de la configuration : `TRAWL_URL`, puis les anciens noms
 * `BYPARR_URL` et `FLARESOLVERR_URL`. Sans barre finale ; `null` sans solveur.
 */
export function challengeSolverUrl(
  env: Record<string, string | undefined> = process.env,
): string | null {
  const url =
    env.TRAWL_URL?.trim() ||
    env.BYPARR_URL?.trim() ||
    env.FLARESOLVERR_URL?.trim();
  return url ? url.replace(/\/+$/, "") : null;
}
