/**
 * Catalogue auto-sync — Plex-like: enqueue ProviderModule.catalog.refresh when
 * status().stale. Extends the former foil-only loop to all catalog corpora.
 * A finished line is still re-checked, at a slower pace ({@link catalogAutoSyncDue}).
 */

import {
  discoverCatalogProviderModules,
  getCatalogProviderModule,
} from "@/core/catalog/catalog";
import {
  BACKGROUND_WORK_KIND,
  BACKGROUND_WORK_STATUS,
  enqueueBackgroundWorkJob,
} from "@/core/collect/jobs/workQueue";
import { catalogueApkPacks } from "@/lib/admin/cataloguePackQueries";
import { prisma } from "@/lib/db/prisma";
import { readEnvFlag, readEnvNumber } from "@/lib/env";
import { createLog } from "@/lib/log";
import type { ProviderCatalogStatus } from "@/types/providerModule";

const apkStoreLog = createLog("apk store");
const catalogueSyncLog = createLog("catalogue sync");

const DEFAULT_CHECK_MS = 60 * 60 * 1000;
/** APK store updates are rare — one probe a day per pack is plenty. */
const DEFAULT_APK_STORE_CHECK_MS = 24 * 60 * 60 * 1000;

type GlobalSyncState = {
  loopStarted?: boolean;
  syncScheduled?: Record<string, boolean>;
};

const globalStateKey = "__placarrCatalogueAutoSync__";

function globalSyncState(): GlobalSyncState {
  const root = globalThis as typeof globalThis &
    Record<string, GlobalSyncState>;
  if (!root[globalStateKey]) root[globalStateKey] = { syncScheduled: {} };
  return root[globalStateKey]!;
}

function isEnabled(): boolean {
  return readEnvFlag(
    ["PLACARR_CATALOGUE_AUTO_SYNC", "PLACARR_FOIL_AUTO_SYNC"],
    true,
  );
}

function checkIntervalMs(): number {
  return readEnvNumber(
    ["PLACARR_CATALOGUE_SYNC_CHECK_MS", "PLACARR_FOIL_SYNC_CHECK_MS"],
    DEFAULT_CHECK_MS,
  );
}

/** Une ligne terminée est recontrôlée une fois par mois. */
const DEFAULT_FINISHED_RECHECK_MS = 30 * 24 * 60 * 60 * 1000;

function finishedRecheckMs(): number {
  return readEnvNumber(
    "PLACARR_CATALOG_FINISHED_RECHECK_MS",
    DEFAULT_FINISHED_RECHECK_MS,
  );
}

/**
 * Faut-il enfiler une Sync automatique ?
 *
 * - ligne vivante (ou sans cycle de vie déclaré) : dès que `status().stale` ;
 * - ligne terminée : on n'y attend plus de nouveautés, mais ce qu'elle porte
 *   déjà peut changer chez ses sources. Elle est donc recontrôlée, à un rythme
 *   espacé (`finishedRecheckMs`) au lieu du délai de péremption ordinaire. La
 *   Sync ne retélécharge que ce dont l'empreinte a changé.
 *
 * Une ligne terminée vide ou jamais synchronisée est à faire tout de suite.
 */
export function catalogAutoSyncDue(input: {
  lifecycle: string | undefined;
  status: Pick<ProviderCatalogStatus, "empty" | "stale" | "lastSyncAt">;
  now?: Date;
  finishedRecheckMs: number;
}): boolean {
  const { lifecycle, status } = input;
  // `stale` reste le seul juge : un catalogue sans source à synchroniser se
  // dit vide mais pas périmé, pour ne pas être relancé sans fin.
  if (!status.stale) return false;
  if (lifecycle !== "finished" || status.empty) return true;
  const last = Date.parse(status.lastSyncAt ?? "");
  if (!Number.isFinite(last)) return true;
  const now = (input.now ?? new Date()).getTime();
  return now - last > input.finishedRecheckMs;
}

function providerIdFromPayload(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const id = (payload as { providerId?: unknown }).providerId;
  return typeof id === "string" && id.trim() ? id.trim() : null;
}

/**
 * Among open syncs for one provider, keep a single job: prefer `running`, else
 * the oldest pending. Everything else is noise from auto-sync re-enqueue.
 */
export function duplicateCatalogProviderSyncIdsToCancel(
  jobs: readonly {
    id: string;
    status: string;
    providerId: string;
    createdAt: Date;
  }[],
): string[] {
  const byProvider = new Map<
    string,
    { id: string; status: string; providerId: string; createdAt: Date }[]
  >();
  for (const job of jobs) {
    if (!job.providerId) continue;
    const list = byProvider.get(job.providerId) ?? [];
    list.push(job);
    byProvider.set(job.providerId, list);
  }
  const cancel: string[] = [];
  for (const group of byProvider.values()) {
    if (group.length <= 1) continue;
    const sorted = [...group].sort(
      (a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
    );
    const running = sorted.find(
      (job) => job.status === BACKGROUND_WORK_STATUS.running,
    );
    const keepId = running?.id ?? sorted[0]!.id;
    for (const job of sorted) {
      if (job.id !== keepId) cancel.push(job.id);
    }
  }
  return cancel;
}

/** Drop piled-up auto-sync twins so the activity menu stays honest. */
export async function collapseDuplicateCatalogProviderSyncJobs(): Promise<number> {
  const open = await prisma.backgroundWorkJob.findMany({
    where: {
      kind: BACKGROUND_WORK_KIND.catalogProviderSync,
      status: {
        in: [BACKGROUND_WORK_STATUS.pending, BACKGROUND_WORK_STATUS.running],
      },
    },
    orderBy: { createdAt: "asc" },
    select: { id: true, status: true, payload: true, createdAt: true },
  });
  const typed = open.flatMap((job) => {
    const providerId = providerIdFromPayload(job.payload);
    if (!providerId) return [];
    return [
      {
        id: job.id,
        status: job.status,
        providerId,
        createdAt: job.createdAt,
      },
    ];
  });
  const cancelIds = duplicateCatalogProviderSyncIdsToCancel(typed);
  if (cancelIds.length === 0) return 0;
  const result = await prisma.backgroundWorkJob.updateMany({
    where: { id: { in: cancelIds } },
    data: {
      status: BACKGROUND_WORK_STATUS.cancelled,
      finishedAt: new Date(),
      lockedAt: null,
      lockedBy: null,
    },
  });
  return result.count;
}

async function hasOpenCatalogProviderSync(
  providerId: string,
): Promise<boolean> {
  const existing = await prisma.backgroundWorkJob.findFirst({
    where: {
      kind: BACKGROUND_WORK_KIND.catalogProviderSync,
      status: {
        in: [BACKGROUND_WORK_STATUS.pending, BACKGROUND_WORK_STATUS.running],
      },
      payload: { path: ["providerId"], equals: providerId },
    },
    select: { id: true },
  });
  return Boolean(existing);
}

export async function maybeEnqueueCatalogueProviderSync(
  providerId: string,
): Promise<boolean> {
  if (!isEnabled()) return false;
  const mdl = getCatalogProviderModule(providerId);
  if (!mdl?.catalog) return false;
  let status;
  try {
    status = await mdl.catalog.status();
  } catch (error) {
    // SQLite busy / transient IO must not kill the catalog supervise loop.
    catalogueSyncLog.warn(
      `status failed for ${providerId}:`,
      error instanceof Error ? error.message : error,
    );
    return false;
  }
  const due = catalogAutoSyncDue({
    lifecycle: mdl.info.catalogLifecycle,
    status,
    finishedRecheckMs: finishedRecheckMs(),
  });
  if (!due) return false;

  const state = globalSyncState();
  state.syncScheduled ??= {};
  if (state.syncScheduled[providerId]) return false;
  state.syncScheduled[providerId] = true;

  try {
    // One open job per provider — the hourly loop used to re-enqueue while
    // dbsfw/dbscg stayed stale, and the menu capped the pile at « 40 en file ».
    if (await hasOpenCatalogProviderSync(providerId)) return false;

    await enqueueBackgroundWorkJob({
      kind: BACKGROUND_WORK_KIND.catalogProviderSync,
      payload: { providerId, auto: true },
      // Do not replaceOpen: that would cancel a job that started running
      // between the check and create. Duplicates are collapsed on the next tick.
    });
    return true;
  } catch (error) {
    catalogueSyncLog.warn(`failed to enqueue ${providerId}:`, error);
    return false;
  } finally {
    state.syncScheduled[providerId] = false;
  }
}

export async function maybeEnqueueAllStaleCatalogueSyncs(): Promise<number> {
  if (!isEnabled()) return 0;
  try {
    const collapsed = await collapseDuplicateCatalogProviderSyncJobs();
    if (collapsed > 0) {
      catalogueSyncLog.warn(
        `collapsed ${collapsed} duplicate catalogProviderSync job(s)`,
      );
    }
  } catch (error) {
    catalogueSyncLog.warn("duplicate collapse failed:", error);
  }
  let n = 0;
  for (const mdl of discoverCatalogProviderModules()) {
    if (await maybeEnqueueCatalogueProviderSync(mdl.info.id)) n += 1;
  }
  n += await maybeEnqueueApkStoreFetches();
  return n;
}

function apkStoreAutoEnabled(): boolean {
  // Suit l'auto-sync du catalogue ; ne peut que le couper pour les APK.
  return readEnvFlag("PLACARR_APK_STORE_AUTO", true) && isEnabled();
}

function apkStoreCheckIntervalMs(): number {
  return readEnvNumber(
    "PLACARR_APK_STORE_CHECK_MS",
    DEFAULT_APK_STORE_CHECK_MS,
  );
}

/**
 * Store APK freshness — enqueue the pack extract, which probes the store
 * first. A newer APK runs the full extract; otherwise the job still refreshes
 * the network catalogue (CDN / LorcanaJSON) and skips Unity.
 */
export async function maybeEnqueueApkStoreFetches(): Promise<number> {
  if (!apkStoreAutoEnabled()) return 0;
  const { readApkStoreMeta } = await import("@/lib/admin/apkStoreFetch");
  let n = 0;
  for (const pack of catalogueApkPacks()) {
    const meta = await readApkStoreMeta(pack.id);
    const checkedAt = Date.parse(meta?.checkedAt ?? "");
    if (
      Number.isFinite(checkedAt) &&
      Date.now() - checkedAt < apkStoreCheckIntervalMs()
    ) {
      continue;
    }
    try {
      await enqueueBackgroundWorkJob({
        kind: BACKGROUND_WORK_KIND.catalogueExtract,
        payload: { target: pack.extractTarget, auto: true },
        replaceOpenForKind: true,
        replaceOpenPayloadMatch: {
          path: ["target"],
          equals: pack.extractTarget,
        },
      });
      n += 1;
    } catch (error) {
      apkStoreLog.warn(`failed to enqueue ${pack.id}:`, error);
    }
  }
  return n;
}

/** Start periodic stale checks (worker boot or admin kick). */
export function startCatalogueAutoSyncLoop(): void {
  if (!isEnabled()) return;
  const state = globalSyncState();
  if (state.loopStarted) return;
  state.loopStarted = true;

  void maybeEnqueueAllStaleCatalogueSyncs();
  setInterval(() => {
    void maybeEnqueueAllStaleCatalogueSyncs();
  }, checkIntervalMs()).unref?.();
}
