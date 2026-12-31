/**
 * Reprise automatique d'une Sync catalogue coupée par un hôte.
 *
 * La couche réseau note les hôtes coupés pendant la Sync
 * (`@/lib/http/syncResume`) ; ici, le worker en tire le job de reprise :
 * même payload, étapes à rejouer, heure de réouverture du circuit. Le cœur ne
 * sait rien de l'hôte ni du pack — il relit le payload du job et la note.
 */
import { isHostUnreachableError } from "@/lib/http/connectTimeout";
import { CIRCUIT_OPEN_CODE } from "@/lib/http/httpClient";
import type { SyncResume } from "@/lib/http/syncResume";

export {
  runWithSyncResumeScope as runWithCatalogSyncResumeScope,
  type SyncResume as CatalogSyncResume,
} from "@/lib/http/syncResume";

/** Au-delà, l'hôte est vraiment mort : on rend la main à l'admin. */
export const CATALOG_SYNC_RESUME_MAX_ATTEMPTS = 6;

/** Marge après la réouverture du circuit — la sonde half-open doit passer. */
const RESUME_MARGIN_MS = 30_000;

/**
 * Attente minimale après une Sync en échec : ses essais rapprochés n'ont pas
 * suffi, la coupure dure plus que quelques minutes.
 */
export const FAILED_SYNC_RESUME_MIN_MS = 15 * 60_000;

export type CatalogSyncResumePlan = {
  runAfter: Date;
  payload: Record<string, unknown>;
};

/** L'erreur, ou une de ses causes, vient-elle d'un hôte injoignable ? */
function comesFromHostDown(error: unknown): boolean {
  const seen = new Set<unknown>();
  let current = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    const { code, cause } = current as { code?: unknown; cause?: unknown };
    if (code === CIRCUIT_OPEN_CODE || isHostUnreachableError(current)) {
      return true;
    }
    current = cause;
  }
  return false;
}

/**
 * La reprise d'une Sync en échec, si le réseau y est pour quelque chose : un
 * hôte noté coupé pendant la Sync, ou une erreur d'hôte injoignable (une
 * seule requête perdue n'ouvre pas de circuit, donc ne note rien). La Sync
 * entière est rejouée : les étapes après l'échec n'ont pas tourné.
 */
export function resumeAfterFailedSync(
  error: unknown,
  cuts: SyncResume | null,
): SyncResume | null {
  if (!cuts && !comesFromHostDown(error)) return null;
  return {
    afterMs: Math.max(cuts?.afterMs ?? 0, FAILED_SYNC_RESUME_MIN_MS),
    reasons: cuts?.reasons ?? [
      error instanceof Error ? error.message : String(error),
    ],
  };
}

/**
 * Le job de reprise : même payload, étapes demandées, `auto` (pas un clic
 * admin), compteur de tentatives. `null` quand rien n'est demandé ou que le
 * plafond est atteint.
 */
export function planCatalogSyncResume(input: {
  payload: Record<string, unknown>;
  resume: SyncResume | null;
  now?: Date;
}): CatalogSyncResumePlan | null {
  if (!input.resume) return null;
  const previous = Number(input.payload.resumeAttempt);
  const attempt =
    (Number.isFinite(previous) && previous > 0 ? previous : 0) + 1;
  if (attempt > CATALOG_SYNC_RESUME_MAX_ATTEMPTS) return null;
  const now = input.now ?? new Date();
  return {
    runAfter: new Date(
      now.getTime() + Math.max(0, input.resume.afterMs) + RESUME_MARGIN_MS,
    ),
    payload: {
      ...input.payload,
      ...(input.resume.only?.length ? { only: [...input.resume.only] } : {}),
      auto: true,
      resumeAttempt: attempt,
    },
  };
}
