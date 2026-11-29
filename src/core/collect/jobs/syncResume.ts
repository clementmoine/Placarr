/**
 * Reprise automatique d'une Sync catalogue coupée par un hôte.
 *
 * La couche réseau note les hôtes coupés pendant la Sync
 * (`@/lib/http/syncResume`) ; ici, le worker en tire le job de reprise :
 * même payload, étapes à rejouer, heure de réouverture du circuit. Le cœur ne
 * sait rien de l'hôte ni du pack — il relit le payload du job et la note.
 */
import type { SyncResume } from "@/lib/http/syncResume";

export {
  runWithSyncResumeScope as runWithCatalogSyncResumeScope,
  type SyncResume as CatalogSyncResume,
} from "@/lib/http/syncResume";

/** Au-delà, l'hôte est vraiment mort : on rend la main à l'admin. */
export const CATALOG_SYNC_RESUME_MAX_ATTEMPTS = 6;

/** Marge après la réouverture du circuit — la sonde half-open doit passer. */
const RESUME_MARGIN_MS = 30_000;

export type CatalogSyncResumePlan = {
  runAfter: Date;
  payload: Record<string, unknown>;
};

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
