import { AsyncQueue, yieldToEventLoop } from "@/lib/async";
import { readEnvNumber } from "@/lib/env";

/**
 * Residual in-process pools for work that still runs inside Next or the worker
 * process (not the DB job queue). Metadata enrich + price refresh enqueue to
 * `BackgroundWorkJob` and run in `pnpm worker`.
 *
 * - Pool I/O (`runBackgroundWork`) : rare same-process tasks.
 * - Pool CPU (`runCpuBackgroundWork`) : image localization / `sharp`.
 *
 * Defaults stay modest; raise via BACKGROUND_IO_CONCURRENCY /
 * BACKGROUND_CPU_CONCURRENCY only if Flare and the host keep up.
 * Job-level parallelism lives on `WORKER_CONCURRENCY` (out-of-process worker).
 */
const DEFAULT_BACKGROUND_IO_CONCURRENCY = 4;
const DEFAULT_BACKGROUND_CPU_CONCURRENCY = 2;

const ioQueue = new AsyncQueue(
  readEnvNumber(
    ["BACKGROUND_IO_CONCURRENCY", "BACKGROUND_WORK_CONCURRENCY"],
    DEFAULT_BACKGROUND_IO_CONCURRENCY,
  ),
);

const cpuQueue = new AsyncQueue(
  readEnvNumber(
    "BACKGROUND_CPU_CONCURRENCY",
    DEFAULT_BACKGROUND_CPU_CONCURRENCY,
  ),
);

async function runYielding<T>(fn: () => Promise<T>): Promise<T> {
  await yieldToEventLoop();
  try {
    return await fn();
  } finally {
    await yieldToEventLoop();
  }
}

/** Travail d'arrière-plan I/O (fetch providers, refresh de prix). */
export function runBackgroundWork<T>(fn: () => Promise<T>): Promise<T> {
  return ioQueue.run(() => runYielding(fn));
}

/** Travail d'arrière-plan CPU (localisation d'images / `sharp`). */
export function runCpuBackgroundWork<T>(fn: () => Promise<T>): Promise<T> {
  return cpuQueue.run(() => runYielding(fn));
}

/**
 * Attend le travail lancé à côté des jobs (copie locale des images). Le worker
 * l'attend avant de sortir : une copie coupée laissait ses liens distants.
 */
export async function backgroundPoolsIdle(): Promise<void> {
  await Promise.all([ioQueue.onIdle(), cpuQueue.onIdle()]);
}
