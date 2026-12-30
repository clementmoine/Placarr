/**
 * Une tranche d'archivage : envoyer, attendre, relire, noter. Le job du worker
 * en enchaîne autant qu'il faut ; tout l'état vit dans le registre, donc une
 * tranche coupée reprend où elle en était.
 */
import {
  isSiteRootOrShallowCitationUrl,
  unwrapWaybackUrl,
} from "@/core/enrich/citations/publicCitationUrl";
import { sleep } from "@/lib/async";
import { isAbortError } from "@/lib/http/abort";
import { throwIfJobAborted } from "@/lib/http/jobAbort";
import { createQuotaBlock, type QuotaBlock } from "@/lib/http/quotaBlock";
import type { ArchiveSites } from "@/types/providerRegistry";

import { harvestCatalogueUrls } from "./archiveHarvest";
import { createArchivePolicy } from "./archivePolicy";
import {
  NOT_YET_READABLE,
  openArchiveStore,
  type ArchiveRow,
  type ArchiveStore,
} from "./archiveStore";
import { copyDefect, readCopyBytes } from "./copyReader";
import { createSavePageNow, type SavePageNow } from "./savePageNow";

/** Le compte dit ses places libres ; l'écart évite d'envoyer en rafale. */
const SUBMIT_INTERVAL_MS = 9_000;
const POLL_INTERVAL_MS = 10_000;
const TICK_MS = 1_000;
/** Garde-fou ; la vraie limite est celle du compte (`freeSlots`). */
const MAX_IN_FLIGHT = 5;
/** Compte plein : ses places reviennent toutes à la minute suivante. */
const SLOT_RECHECK_MS = 5_000;
const SLICE_MS = 5 * 60_000;
/** Une capture dure deux minutes au plus : on l'attend en fin de tranche. */
const DRAIN_MS = 150_000;
const HARVEST_EVERY_MS = 24 * 60 * 60_000;
/** Pause demandée par un autre processus : on revient voir. */
const BLOCKED_RECHECK_MS = 15 * 60_000;

/** Motifs où réessayer ne changera rien. */
const FINAL_REASON =
  /^error:(?:blocked|blocked-url|no-access|no-request|not-found|unauthorized|filesize-limit|ftp-access-denied|invalid-url-syntax|invalid-host-resolution|method-not-allowed|not-implemented|network-authentication-required|too-many-redirects)$/;

const quotaBlock = createQuotaBlock("web-archive-save");

export class ArchiveKeysError extends Error {
  constructor() {
    super("Archive.org refuse les clés (ou elles manquent dans .env)");
    this.name = "ArchiveKeysError";
  }
}

export type ArchiveSliceResult = {
  sent: number;
  archived: number;
  refused: number;
  /** Délai avant le prochain envoi possible ; `null` : plus rien à envoyer. */
  resumeInMs: number | null;
};

export type ArchiveSliceOptions = {
  store: ArchiveStore;
  client?: SavePageNow;
  signal?: AbortSignal;
  onProgress?: (line: string) => void;
  readCopy?: typeof readCopyBytes;
  quota?: Pick<QuotaBlock, "mark" | "isBlocked">;
  sliceMs?: number;
  now?: () => number;
  wait?: (ms: number, signal?: AbortSignal) => Promise<void>;
};

export async function runArchiveSlice({
  store,
  client = createSavePageNow(),
  signal,
  onProgress = () => {},
  readCopy = readCopyBytes,
  quota = quotaBlock,
  sliceMs = SLICE_MS,
  now = Date.now,
  wait = sleep,
}: ArchiveSliceOptions): Promise<ArchiveSliceResult> {
  const result: ArchiveSliceResult = {
    sent: 0,
    archived: 0,
    refused: 0,
    resumeInMs: 0,
  };
  if (quota.isBlocked()) {
    return { ...result, resumeInMs: BLOCKED_RECHECK_MS };
  }

  const refuse = (row: ArchiveRow, reason: string) => {
    store.markRefused(row, reason);
    result.refused += 1;
    onProgress(`refusée (${reason}) : ${row.url}`);
  };
  const failed = (row: ArchiveRow, reason: string) => {
    if (FINAL_REASON.test(reason)) refuse(row, reason);
    else store.markFailed(row, reason);
  };

  async function reread(row: ArchiveRow): Promise<void> {
    const copy = row.copyUrl ? unwrapWaybackUrl(row.copyUrl) : null;
    if (!copy) return failed(row, "copie sans adresse");
    // Une annonce finie renvoie vers l'accueil : ce n'est plus la source.
    if (
      copy.originalUrl !== row.url &&
      isSiteRootOrShallowCitationUrl(copy.originalUrl)
    ) {
      return refuse(row, "redirigée vers l'accueil du site");
    }
    try {
      const bytes = await readCopy(copy.timestamp, copy.originalUrl, signal);
      const defect = copyDefect(row.kind, bytes);
      if (defect) return refuse(row, defect);
      store.markArchived(row);
      result.archived += 1;
      onProgress(`archivée et relue : ${row.copyUrl}`);
    } catch (error) {
      if (isAbortError(error)) throw error;
      throwIfJobAborted(signal);
      store.markFailed(row, NOT_YET_READABLE);
    }
  }

  const startedAt = now();
  let pausedForMs: number | null = null;
  const pause = (retryAfterMs: number, reason: string) => {
    pausedForMs = Math.max(pausedForMs ?? 0, retryAfterMs);
    quota.mark(retryAfterMs, reason);
    onProgress(`pause de ${Math.round(retryAfterMs / 60_000)} min : ${reason}`);
  };
  let nextSubmitAt = Number.NEGATIVE_INFINITY;
  let lastPollAt = Number.NEGATIVE_INFINITY;

  for (;;) {
    throwIfJobAborted(signal);
    for (const row of store.toReread()) await reread(row);

    let inFlight = store.inFlight();
    if (inFlight.length && now() - lastPollAt >= POLL_INTERVAL_MS) {
      lastPollAt = now();
      const states = await client.states(
        inFlight.flatMap((row) => row.jobId ?? []),
        signal,
      );
      for (const row of inFlight) {
        const state = row.jobId ? states.get(row.jobId) : undefined;
        if (state?.status === "saved") {
          store.markSaved(row, state.timestamp, state.originalUrl);
        } else if (state?.status === "failed") {
          failed(row, state.reason);
        } else if (state?.status === "paused") {
          store.requeue(row);
          pause(state.retryAfterMs, state.reason);
        }
      }
      if (states.size) continue;
      inFlight = store.inFlight();
    }

    const elapsed = now() - startedAt;
    const accepting = pausedForMs == null && elapsed < sliceMs;
    if (!inFlight.length && !accepting) break;
    if (elapsed >= sliceMs + DRAIN_MS) break;

    if (accepting && inFlight.length < MAX_IN_FLIGHT && now() >= nextSubmitAt) {
      const row = store.next();
      if (row) {
        if ((await client.freeSlots(signal)) === 0) {
          nextSubmitAt = now() + SLOT_RECHECK_MS;
          continue;
        }
        nextSubmitAt = now() + SUBMIT_INTERVAL_MS;
        const outcome = await client.submit(row.url, signal);
        if (outcome.status === "unauthorized") throw new ArchiveKeysError();
        if (outcome.status === "accepted") {
          store.markSent(row, outcome.jobId);
          result.sent += 1;
        } else if (outcome.status === "failed") {
          failed(row, outcome.reason);
        } else {
          pause(outcome.retryAfterMs, outcome.reason);
        }
        continue;
      }
      if (!inFlight.length) break;
    }
    await wait(TICK_MS, signal);
  }

  const nextWork = store.inFlight().length ? 0 : store.msUntilNextWork();
  result.resumeInMs =
    nextWork == null ? null : Math.max(nextWork, pausedForMs ?? 0);
  return result;
}

/**
 * Délai avant la tranche suivante. Même quand tout est envoyé, les catalogues
 * sont relus chaque jour : une source ajoutée part sans qu'on relance.
 */
export function msUntilNextSlice(
  workInMs: number | null,
  harvestedAt: number,
  now = Date.now(),
): number {
  const harvestInMs = Math.max(harvestedAt + HARVEST_EVERY_MS - now, 0);
  return workInMs == null ? harvestInMs : Math.min(workInMs, harvestInMs);
}

/** Ce que lance le job : récolte si elle date, puis une tranche. */
export async function runArchiveJob(
  sites: readonly ArchiveSites[],
  opts: Pick<ArchiveSliceOptions, "signal" | "onProgress"> = {},
): Promise<ArchiveSliceResult & { resumeInMs: number }> {
  const store = openArchiveStore();
  try {
    if (msUntilNextSlice(null, store.harvestedAt()) === 0) {
      const added = await harvestCatalogueUrls(store, {
        targetOf: createArchivePolicy(sites),
        signal: opts.signal,
      });
      opts.onProgress?.(`${added} adresses ajoutées depuis les catalogues`);
    }
    const slice = await runArchiveSlice({ ...opts, store });
    return {
      ...slice,
      resumeInMs: msUntilNextSlice(slice.resumeInMs, store.harvestedAt()),
    };
  } finally {
    store.close();
  }
}
