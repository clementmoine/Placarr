import { byparrConcurrency } from "@/lib/http/flareSolverr";

/**
 * Interactive worker concurrency: I/O-bound enrich vs the Byparr slots.
 */
export function resolveInteractiveWorkerConcurrency(
  // Plain record, not `NodeJS.ProcessEnv`: Next declares NODE_ENV required
  // there, which would force every caller to fake it.
  env: Record<string, string | undefined> = process.env,
): { concurrency: number; cappedForFlare: boolean } {
  const raw = Number.parseInt(
    env.WORKER_CONCURRENCY ||
      env.BACKGROUND_IO_CONCURRENCY ||
      env.BACKGROUND_WORK_CONCURRENCY ||
      "",
    10,
  );
  const flareConfigured = Boolean(
    env.BYPARR_URL?.trim() || env.FLARESOLVERR_URL?.trim(),
  );
  const forceHighConcurrency = Boolean(env.WORKER_CONCURRENCY_FORCE?.trim());
  // Default 6 drains manga/game backlogs when scrapes are direct. With Byparr
  // configured, default 2 — every job shares the Byparr slots.
  const requested =
    Number.isFinite(raw) && raw > 0 ? raw : flareConfigured ? 2 : 6;

  // Cap unless explicitly forced: more jobs than twice the Byparr slots →
  // 90s soft timeouts and abandoned progressive stores (audit P2). A job
  // spends part of its time on direct APIs, hence two jobs per slot.
  const flareCap = 2 * byparrConcurrency(env);
  if (flareConfigured && !forceHighConcurrency && requested > flareCap) {
    return { concurrency: flareCap, cappedForFlare: true };
  }
  return { concurrency: requested, cappedForFlare: false };
}
