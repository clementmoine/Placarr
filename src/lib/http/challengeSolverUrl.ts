import { EnvSource, readEnv } from "@/lib/env";
/**
 * Adresse du solveur anti-bot (Trawl, compatible FlareSolverr `/v1`).
 *
 * Seul lecteur de la configuration : `TRAWL_URL`, puis les anciens noms
 * `BYPARR_URL` et `FLARESOLVERR_URL`. Sans barre finale ; `null` sans solveur.
 */
export function challengeSolverUrl(env?: EnvSource): string | null {
  const url = readEnv(["TRAWL_URL", "BYPARR_URL", "FLARESOLVERR_URL"], env);
  return url ? url.replace(/\/+$/, "") : null;
}
