import { trawlConcurrency } from "@/lib/http/trawl";
import { challengeSolverUrl } from "@/lib/http/challengeSolverUrl";
import { EnvSource, hasEnv, readEnvNumberOrNull } from "@/lib/env";

/**
 * Interactive worker concurrency: I/O-bound enrich vs the Trawl slots.
 */
export function resolveInteractiveWorkerConcurrency(env?: EnvSource): {
  concurrency: number;
  cappedForFlare: boolean;
} {
  const raw = readEnvNumberOrNull(
    [
      "WORKER_CONCURRENCY",
      "BACKGROUND_IO_CONCURRENCY",
      "BACKGROUND_WORK_CONCURRENCY",
    ],
    { source: env },
  );
  const flareConfigured = challengeSolverUrl(env) !== null;
  const forceHighConcurrency = hasEnv("WORKER_CONCURRENCY_FORCE", env);
  // Default 6 drains manga/game backlogs when scrapes are direct. With Trawl
  // configured, default 2 — every job shares the Trawl slots.
  const requested = raw ?? (flareConfigured ? 2 : 6);

  // Cap unless explicitly forced: more jobs than twice the Trawl slots →
  // 90s soft timeouts and abandoned progressive stores (audit P2). A job
  // spends part of its time on direct APIs, hence two jobs per slot.
  const trawlCap = 2 * trawlConcurrency(env);
  if (flareConfigured && !forceHighConcurrency && requested > trawlCap) {
    return { concurrency: trawlCap, cappedForFlare: true };
  }
  return { concurrency: requested, cappedForFlare: false };
}
