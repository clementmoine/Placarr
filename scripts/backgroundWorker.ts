#!/usr/bin/env npx tsx
/**
 * Out-of-process background worker.
 *
 * Next.js only enqueues rows into `BackgroundWorkJob`; this process claims
 * them (SKIP LOCKED) and runs work off the request event loop.
 *
 * Pools (set `WORKER_KINDS`):
 *   interactive (default) → metadata + price + extract (+ catalog fallback)
 *   catalog               → catalogProviderSync (+ its stored legacy kinds)
 *   all / *               → every kind (legacy / debug)
 *
 *   pnpm worker
 *   pnpm worker:catalog
 *   pnpm worker:dev          # superviseDevWorker (restart-on-exit)
 *   docker compose --profile dev up worker worker-catalog
 */

import "dotenv/config";
// Les providers s'annoncent au core par le registre (hub Catalogue et ses
// crochets, ADR-050) : chargé dès le démarrage, comme côté serveur Next.
import "../src/core/catalog/registry";

import { randomUUID } from "node:crypto";

import {
  claimNextBackgroundWorkJob,
  completeBackgroundWorkJob,
  DEFAULT_STALE_RUNNING_MS,
  failBackgroundWorkJob,
  isBackgroundWorkJobCancelled,
  pruneFinishedBackgroundWorkJobs,
  recoverStaleRunningBackgroundWorkJobs,
  releaseRunningJobsForWorker,
  resolveWorkerKinds,
  INTERACTIVE_WORKER_KINDS,
  BACKGROUND_WORK_KIND,
} from "../src/core/collect/jobs/workQueue";

const BACKGROUND_WORK_KIND_METADATA_REFRESH =
  BACKGROUND_WORK_KIND.metadataRefresh;
import {
  abandonBackgroundWorkJob,
  isBackgroundWorkAbandonedError,
  isBackgroundWorkInterruptedError,
} from "../src/core/collect/jobs/workJobOutcome";
import { backgroundPoolsIdle } from "../src/core/collect/jobs/backgroundWorkQueue";
import { withLegacyCatalogKinds } from "../src/core/collect/jobs/legacyCatalogKinds";
import { executeBackgroundWorkJob } from "../src/core/collect/jobs/workRunner";
import {
  startWorkWakeup,
  type WorkWakeup,
} from "../src/core/collect/jobs/workWakeup";
import { resolveInteractiveWorkerConcurrency } from "../src/core/collect/jobs/workerConcurrency";
import {
  resolveWorkerDrainTimeoutMs,
  startWorkerDrain,
  type WorkerDrain,
} from "./workerDrain";
import { sleep } from "@/lib/async";

const WORKER_ID = process.env.WORKER_ID || `worker-${randomUUID().slice(0, 8)}`;
/** Interrogation rapprochée : seulement tant que l'écoute `NOTIFY` est tombée. */
const POLL_IDLE_MS = Number.parseInt(process.env.WORKER_POLL_MS || "1000", 10);
/**
 * Non-foil stale window. Foil uses a shorter heartbeat window inside
 * `recoverStaleRunningBackgroundWorkJobs` (see FOIL_STALE_RUNNING_MS).
 */
const STALE_RECOVER_MS = Number.parseInt(
  process.env.WORKER_STALE_RECOVER_MS || String(DEFAULT_STALE_RUNNING_MS),
  10,
);
/** How often to sweep zombie running locks (foil orphans especially). */
const STALE_SWEEP_MS = Number.parseInt(
  process.env.WORKER_STALE_SWEEP_MS || String(60 * 1000),
  10,
);

/** Default pool: keep heavy catalog crawls off the interactive enrich worker. */
function resolveClaimKinds(): readonly string[] | null {
  return withLegacyCatalogKinds(
    process.env.WORKER_KINDS?.trim()
      ? resolveWorkerKinds(process.env.WORKER_KINDS)
      : INTERACTIVE_WORKER_KINDS,
  );
}

/** Item-grain kinds — claim/complete would drown stdout during shelf refresh. */
const CHATTY_WORKER_KINDS = new Set<string>([
  "metadataRefresh",
  "priceRefresh",
]);

function workerLogVerbose(): boolean {
  const raw = process.env.WORKER_LOG_VERBOSE?.trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes";
}

function shouldLogJobLifecycle(kind: string): boolean {
  return workerLogVerbose() || !CHATTY_WORKER_KINDS.has(kind);
}

let stopping = false;
/**
 * Dev reload (`WORKER_DRAIN_SIGNAL` from superviseDevWorker): finish in-flight
 * jobs, claim nothing new, then exit — never release a running Sync.
 */
let draining = false;
let drain: WorkerDrain | null = null;
/**
 * Handed to every job: aborts at the drain deadline so a long Sync stops at
 * its next HTTP call / step boundary instead of holding the reload forever.
 */
const workerInterrupt = new AbortController();
/** After the deadline, jobs deaf to the signal get this long before a hard exit. */
const DRAIN_HARD_EXIT_GRACE_MS = 30_000;
const claimKinds = resolveClaimKinds();
let wakeup: WorkWakeup | null = null;

async function processOneJob(wakeup: WorkWakeup): Promise<boolean> {
  const job = await claimNextBackgroundWorkJob(WORKER_ID, claimKinds);
  if (!job) return false;
  // Prendre un job peut en débloquer un autre (un prix cède à la dernière
  // métadonnée en attente) : les slots endormis reviennent voir.
  wakeup.wake();

  if (shouldLogJobLifecycle(job.kind)) {
    console.info(`[Worker ${WORKER_ID}] claimed ${job.kind} ${job.id}`, {
      itemId: job.itemId,
      attempts: job.attempts,
    });
  }

  try {
    if (await isBackgroundWorkJobCancelled(job.id)) {
      console.info(`[Worker ${WORKER_ID}] skipped cancelled job ${job.id}`);
      return true;
    }
    await executeBackgroundWorkJob(job, { signal: workerInterrupt.signal });
    if (await isBackgroundWorkJobCancelled(job.id)) {
      console.info(`[Worker ${WORKER_ID}] stopped cancelled job ${job.id}`);
      return true;
    }
    await completeBackgroundWorkJob(job.id);
    if (shouldLogJobLifecycle(job.kind)) {
      console.info(`[Worker ${WORKER_ID}] completed ${job.id}`);
    }
  } catch (error) {
    if (isBackgroundWorkInterruptedError(error)) {
      // Neither done nor failed: released to pending when the worker exits.
      console.info(
        `[Worker ${WORKER_ID}] interrupted ${job.kind} ${job.id} for reload — back to pending on exit`,
      );
      return true;
    }
    if (isBackgroundWorkAbandonedError(error)) {
      await abandonBackgroundWorkJob(job.id, error.message);
      console.info(
        `[Worker ${WORKER_ID}] abandoned ${job.id} (${error.reason})`,
      );
      return true;
    }
    console.error(`[Worker ${WORKER_ID}] failed ${job.id}:`, error);
    await failBackgroundWorkJob(job.id, error, {
      // Foil CDN scrape is expensive — do not auto-retry three times.
      maxAttempts: job.kind === "foilExtract" ? job.attempts : undefined,
    });
  }
  return true;
}

async function runSlot(slot: number, wakeup: WorkWakeup): Promise<void> {
  while (!stopping && !draining) {
    try {
      const signal = wakeup.signal();
      const worked = await processOneJob(wakeup);
      if (!worked) await wakeup.wait(signal);
    } catch (error) {
      console.error(`[Worker ${WORKER_ID}] slot ${slot} error:`, error);
      await sleep(POLL_IDLE_MS);
    }
  }
}

function isDbUnavailableError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code =
    "code" in error ? String((error as { code?: unknown }).code) : "";
  if (code === "ECONNREFUSED" || code === "P1001" || code === "P1017") {
    return true;
  }
  const message = error instanceof Error ? error.message : String(error ?? "");
  return /ECONNREFUSED|Can't reach database|Connection refused|Connection terminated/i.test(
    message,
  );
}

async function sweepStaleLocks(): Promise<void> {
  try {
    const { requeued, abandoned } =
      await recoverStaleRunningBackgroundWorkJobs(STALE_RECOVER_MS);
    if (requeued > 0 || abandoned > 0) {
      console.warn(
        `[Worker ${WORKER_ID}] stale recovery: requeued=${requeued} abandoned=${abandoned}`,
      );
    }
  } catch (error) {
    // Relancé chaque minute : une base lente ne doit pas arrêter le worker.
    console.warn(`[Worker ${WORKER_ID}] stale recovery skipped`, error);
  }
}

const PRUNE_FINISHED_JOBS_EVERY_MS = 6 * 60 * 60 * 1000;

async function pruneFinishedJobs(): Promise<void> {
  try {
    const removed = await pruneFinishedBackgroundWorkJobs();
    if (removed > 0) {
      console.info(`[Worker ${WORKER_ID}] pruned ${removed} finished job(s)`);
    }
  } catch (error) {
    // Le ménage ne doit jamais arrêter le worker : il repassera plus tard.
    console.warn(`[Worker ${WORKER_ID}] finished-job prune skipped`, error);
  }
}

/** Wait until Prisma can reach Postgres (hybrid Mac: compose db + host workers). */
async function waitForDatabase(opts?: {
  attempts?: number;
  delayMs?: number;
}): Promise<void> {
  const attempts = opts?.attempts ?? 30;
  const delayMs = opts?.delayMs ?? 2000;
  const { prisma } = await import("../src/lib/db/prisma");
  let last: unknown;
  for (let i = 1; i <= attempts; i += 1) {
    try {
      await prisma.$queryRaw`SELECT 1`;
      if (i > 1) {
        console.info(`[Worker ${WORKER_ID}] database ready (attempt ${i})`);
      }
      return;
    } catch (error) {
      last = error;
      if (!isDbUnavailableError(error)) throw error;
      console.warn(
        `[Worker ${WORKER_ID}] waiting for database (${i}/${attempts})…`,
      );
      await sleep(delayMs);
    }
  }
  throw last instanceof Error
    ? last
    : new Error("database unreachable after wait");
}

async function main(): Promise<void> {
  if (claimKinds && claimKinds.length === 0) {
    console.error(
      `[Worker ${WORKER_ID}] WORKER_KINDS matched no known kinds — refusing to start (use interactive, catalog, all, or kind ids)`,
    );
    process.exit(1);
  }

  // Filet : une promesse oubliée arrêterait toutes les tâches en cours, dont
  // une Sync de plusieurs heures. Elle reste une erreur à corriger, au journal.
  process.on("unhandledRejection", (error) => {
    console.error(`[Worker ${WORKER_ID}] unhandled rejection:`, error);
  });

  // Registered first: SIGUSR2's default action would kill the process.
  process.on("SIGUSR2", () => {
    if (draining || stopping) return;
    draining = true;
    wakeup?.close();
    const timeoutMs = resolveWorkerDrainTimeoutMs(process.env);
    console.info(
      `[Worker ${WORKER_ID}] draining for reload — finishing in-flight jobs (≤ ${Math.round(timeoutMs / 1000)}s), claiming nothing new`,
    );
    drain = startWorkerDrain({
      timeoutMs,
      log: (line) => console.warn(`[Worker ${WORKER_ID}] ${line}`),
    });
    drain.signal.addEventListener(
      "abort",
      () => {
        workerInterrupt.abort(drain?.signal.reason);
        const hardExit = setTimeout(() => {
          void exitAfterDrain("hard exit — a job ignored the interruption");
        }, DRAIN_HARD_EXIT_GRACE_MS);
        if (typeof hardExit.unref === "function") hardExit.unref();
      },
      { once: true },
    );
  });

  const { concurrency, cappedForFlare } = resolveInteractiveWorkerConcurrency();
  const kindsLabel = claimKinds?.join(",") ?? "all";
  console.info(
    `[Worker ${WORKER_ID}] starting (concurrency=${concurrency}, poll=${POLL_IDLE_MS}ms, kinds=${kindsLabel})`,
  );
  if (cappedForFlare) {
    console.warn(
      `[Worker ${WORKER_ID}] capped concurrency to 2 × BYPARR_CONCURRENCY. Set WORKER_CONCURRENCY_FORCE=1 to override.`,
    );
  }

  await waitForDatabase();

  const recoverTimer = setInterval(() => {
    void sweepStaleLocks();
  }, STALE_SWEEP_MS);
  if (typeof recoverTimer.unref === "function") recoverTimer.unref();

  await sweepStaleLocks();

  const pruneTimer = setInterval(() => {
    void pruneFinishedJobs();
  }, PRUNE_FINISHED_JOBS_EVERY_MS);
  if (typeof pruneTimer.unref === "function") pruneTimer.unref();
  void pruneFinishedJobs();

  const { CATALOG_WORKER_KINDS } =
    await import("../src/core/collect/jobs/workQueue");
  const runsCatalogueAutoSync =
    !claimKinds ||
    claimKinds.some((kind) =>
      (CATALOG_WORKER_KINDS as readonly string[]).includes(kind),
    );
  if (runsCatalogueAutoSync) {
    const { startCatalogueAutoSyncLoop } =
      await import("../src/lib/admin/catalogueAutoSync");
    startCatalogueAutoSyncLoop();
  }

  // Fiches produites par des règles d'enrichissement plus anciennes : le
  // worker qui traite les rafraîchissements les reprend de lui-même.
  const runsMetadataRefresh =
    !claimKinds || claimKinds.includes(BACKGROUND_WORK_KIND_METADATA_REFRESH);
  if (runsMetadataRefresh) {
    const { startEnrichmentRevisionSweepLoop } =
      await import("../src/core/collect/jobs/enrichmentRevisionSweep");
    startEnrichmentRevisionSweepLoop();
  }

  let shuttingDown: Promise<void> | null = null;
  const shutdown = async (signal: string) => {
    if (stopping) return shuttingDown ?? Promise.resolve();
    stopping = true;
    wakeup?.close();
    console.info(`[Worker ${WORKER_ID}] shutting down on ${signal}`);
    clearInterval(recoverTimer);
    clearInterval(pruneTimer);
    const count = await releaseRunningJobsForWorker(WORKER_ID);
    if (count > 0) {
      console.info(
        `[Worker ${WORKER_ID}] released ${count} running job(s) back to pending`,
      );
    }
  };
  process.on("SIGINT", () => {
    shuttingDown = shutdown("SIGINT").finally(() => process.exit(0));
  });
  process.on("SIGTERM", () => {
    shuttingDown = shutdown("SIGTERM").finally(() => process.exit(0));
  });

  const slotsWakeup = startWorkWakeup({ pollMs: POLL_IDLE_MS });
  wakeup = slotsWakeup;
  // Signal de drain reçu pendant le démarrage : rien à écouter.
  if (draining || stopping) slotsWakeup.close();
  await Promise.all(
    Array.from({ length: concurrency }, (_, slot) =>
      runSlot(slot, slotsWakeup),
    ),
  );
  if (draining && !stopping) {
    clearInterval(recoverTimer);
    clearInterval(pruneTimer);
    // Copies d'images lancées par les jobs finis ; le délai de drain les borne.
    await backgroundPoolsIdle();
    await exitAfterDrain("drained");
  }
}

let exiting = false;
/** Release what is still ours (interrupted jobs) to pending, then exit for reload. */
async function exitAfterDrain(reason: string): Promise<void> {
  if (exiting) return;
  exiting = true;
  drain?.settle();
  try {
    const count = await releaseRunningJobsForWorker(WORKER_ID);
    console.info(
      `[Worker ${WORKER_ID}] ${reason} — exiting for reload${count > 0 ? ` (released ${count} job(s) to pending)` : ""}`,
    );
  } catch (error) {
    console.error(`[Worker ${WORKER_ID}] release before reload failed:`, error);
  }
  process.exit(0);
}

main().catch((error) => {
  console.error("[Worker] fatal:", error);
  process.exit(1);
});
