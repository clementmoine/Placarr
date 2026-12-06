import { trawlConcurrency } from "@/lib/http/trawl";
import { challengeSolverUrl } from "@/lib/http/challengeSolverUrl";

/**
 * Interactive worker concurrency: I/O-bound enrich vs the Trawl slots.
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
  const flareConfigured = challengeSolverUrl(env) !== null;
  const forceHighConcurrency = Boolean(env.WORKER_CONCURRENCY_FORCE?.trim());
  // Default 6 drains manga/game backlogs when scrapes are direct. With Trawl
  // configured, default 2 — every job shares the Trawl slots.
  const requested =
    Number.isFinite(raw) && raw > 0 ? raw : flareConfigured ? 2 : 6;

  // Cap unless explicitly forced: more jobs than twice the Trawl slots →
  // 90s soft timeouts and abandoned progressive stores (audit P2). A job
  // spends part of its time on direct APIs, hence two jobs per slot.
  const trawlCap = 2 * trawlConcurrency(env);
  if (flareConfigured && !forceHighConcurrency && requested > trawlCap) {
    return { concurrency: trawlCap, cappedForFlare: true };
  }
  return { concurrency: requested, cappedForFlare: false };
}
