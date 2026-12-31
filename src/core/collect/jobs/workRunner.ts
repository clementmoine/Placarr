import type { Prisma, Type } from "@/generated/prisma/browser";

import {
  adoptItemMetadataRefreshOnWorker,
  finishItemMetadataRefresh,
  isAbortError,
  type ItemMetadataRefreshSession,
} from "@/core/collect/jobs/metadataRefreshSession";
import {
  BACKGROUND_WORK_KIND,
  BACKGROUND_WORK_STATUS,
  enqueueBackgroundWorkJob,
  isBackgroundWorkJobCancelled,
  mergeBackgroundWorkJobPayload,
  mergeCatalogueExtractCompletedStep,
  touchBackgroundWorkJobLock,
  type ApkStoreFetchJobPayload,
  type BackgroundWorkJobRow,
  type CatalogueExtractJobPayload,
  type MetadataRefreshJobPayload,
  type PriceRefreshJobPayload,
} from "@/core/collect/jobs/workQueue";
import { runCancellableJob } from "@/core/collect/jobs/jobCancellation";
import {
  planCatalogSyncResume,
  resumeAfterFailedSync,
  runWithCatalogSyncResumeScope,
  type CatalogSyncResume,
} from "@/core/collect/jobs/syncResume";
import { BACKGROUND_WORK_MAX_ATTEMPTS } from "@/core/collect/jobs/retryDelay";
import {
  BackgroundWorkAbandonedError,
  BackgroundWorkInterruptedError,
  isBackgroundWorkInterruptedError,
} from "@/core/collect/jobs/workJobOutcome";
import {
  isCoverResolutionAcceptable,
  readFileImageMetrics,
} from "@/core/enrich/media/imageMetrics";
import { localMediaFilePath } from "@/lib/media/localMediaPath";
import { fetchAndStoreMetadata } from "@/core/enrich";
import { resolveGameMetadataPlatform } from "@/core/enrich/platform";
import { isPrintKey } from "@/core/identify/printKey";
import {
  itemPricesContextFromRecord,
  itemPricesRefreshForceReason,
  refreshItemPricesFromContext,
  type ItemPricesContext,
} from "@/core/commerce/pricing/itemDisplay";
import { repairProviderExternalLinksForItem } from "@/core/enrich/persistProviderExternalLinks";
import { attachSeriesSiblingBarcodesFromProviders } from "@/core/collect/seriesSiblingBarcodes";
import { prisma } from "@/lib/db/prisma";
import { runWithJobAbortSignal, throwIfJobAborted } from "@/lib/http/jobAbort";
import { parseCatalogueCheckpointStep } from "@/lib/admin/catalogueExtractCheckpoint";
import {
  catalogueExtractTimeoutMs,
  normalizeCatalogueExtractScope,
  normalizeCatalogueExtractTarget,
  runCatalogueExtractCommand,
} from "@/lib/admin/catalogueExtractRunner";
import { createLog } from "@/lib/log";

const catalogProviderSyncLog = createLog("catalogProviderSync");
const metadataRefreshLog = createLog("MetadataRefresh");
const rawLog = createLog();
const priceRefreshLog = createLog("PriceRefresh");
const titleIdfLog = createLog("TitleIdf");
const providerAuditLog = createLog("ProviderAudit");
const webArchiveLog = createLog("WebArchive");
const pricesLog = createLog("Prices");
const seriesBarcodesLog = createLog("SeriesBarcodes");

const CANCEL_POLL_MS = 2_000;
/** Foil CDN scrapes can run 15–40 min — refresh lock so stale recovery stays off. */
const FOIL_LOCK_HEARTBEAT_MS = 60_000;

/**
 * Garde le verrou d'un job long : un battement tout de suite, puis un par
 * minute. Un battement raté (base trop lente) est noté, jamais fatal : le
 * suivant le rattrape bien avant que le verrou soit jugé abandonné.
 */
function startLockHeartbeat(jobId: string): () => void {
  const beat = () => {
    touchBackgroundWorkJobLock(jobId).catch((error) => {
      rawLog.warn(`heartbeat missed for ${jobId}:`, error);
    });
  };
  const timer = setInterval(beat, FOIL_LOCK_HEARTBEAT_MS);
  timer.unref?.();
  beat();
  return () => clearInterval(timer);
}
/** Hard ceiling: spinner must not sit forever behind Flare scrapes. */
const METADATA_JOB_TIMEOUT_MS = 90_000;
/** Price scrapes must not monopolize every worker slot for minutes. */
const PRICE_JOB_TIMEOUT_MS = 60_000;

function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  onTimeout: () => void,
): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      onTimeout();
      resolve(undefined);
    }, timeoutMs);
    if (typeof timer.unref === "function") timer.unref();
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

async function prepareItemForMetadataRefresh(input: {
  itemId: string;
  clearRemoteCover?: boolean;
  preserveUserCover?: boolean;
}): Promise<void> {
  // Scan historically stored `name = printKey` without the column — local
  // catalogue adapters only resolve by printKey. Recover before fetch.
  {
    const row = await prisma.item.findUnique({
      where: { id: input.itemId },
      select: { name: true, printKey: true },
    });
    if (row && !row.printKey?.trim() && isPrintKey(row.name)) {
      await prisma.item.update({
        where: { id: input.itemId },
        data: { printKey: row.name.trim().toLowerCase() },
      });
    }
  }

  if (input.clearRemoteCover) {
    const item = await prisma.item.findUnique({
      where: { id: input.itemId },
      select: { imageUrl: true },
    });
    if (item?.imageUrl?.startsWith("http")) {
      await prisma.item.update({
        where: { id: input.itemId },
        data: { imageUrl: null },
      });
    }
  }

  // Catalogue soft-propagate keeps the collector's local crop/pin intact.
  if (input.preserveUserCover) return;

  const itemForCoverReset = await prisma.item.findUnique({
    where: { id: input.itemId },
    select: { imageUrl: true },
  });
  if (itemForCoverReset?.imageUrl?.startsWith("/uploads/")) {
    const metrics = await readFileImageMetrics(
      localMediaFilePath(itemForCoverReset.imageUrl) ?? "",
    );
    if (!isCoverResolutionAcceptable(metrics)) {
      await prisma.item.update({
        where: { id: input.itemId },
        data: { imageUrl: null },
      });
    }
  }
}

async function enqueuePricesAfterMetadata(itemId: string): Promise<void> {
  const item = await prisma.item.findUnique({
    where: { id: itemId },
    include: { shelf: true, metadata: true },
  });
  if (!item) return;

  try {
    await repairProviderExternalLinksForItem(itemId);
    const context = itemPricesContextFromRecord(item);
    const forceReason = await itemPricesRefreshForceReason(context);
    if (!forceReason) return;

    // Soft for age/missing; force when an approved fiche URL disagrees with the
    // cached reference offer (generic Slim vs Pink pin).
    const force = forceReason === "approved-fiche-mismatch";

    await enqueueBackgroundWorkJob({
      kind: BACKGROUND_WORK_KIND.priceRefresh,
      itemId: context.id,
      userId: item.userId,
      replaceOpenForItem: true,
      payload: {
        id: context.id,
        barcode: context.barcode,
        name: context.name,
        metadataId: context.metadataId,
        metadataTitle: context.metadataTitle,
        metadataAliases: context.metadataAliases,
        metadataReleaseDate: context.metadataReleaseDate,
        metadataPlatformKey: context.metadataPlatformKey,
        metadataExternalIds: context.metadataExternalIds,
        metadataBarcodes: context.metadataBarcodes,
        metadataFacts: context.metadataFacts,
        shelfType: context.shelfType,
        shelfName: context.shelfName,
        printKey: context.printKey,
        force,
      } as unknown as Prisma.InputJsonValue,
    });
  } catch (error) {
    pricesLog.error(
      `Failed to enqueue post-metadata refresh for item ${itemId}:`,
      error,
    );
  }
}

/** Seed ISBN → series siblings EANs → soft price enqueue for newly barcoded. */
async function attachSeriesBarcodesAfterMetadata(
  itemId: string,
): Promise<void> {
  try {
    const { attached } = await attachSeriesSiblingBarcodesFromProviders(itemId);
    for (const row of attached) {
      await enqueuePricesAfterMetadata(row.itemId);
    }
  } catch (error) {
    seriesBarcodesLog.error(
      `Failed to attach sibling EANs for item ${itemId}:`,
      error,
    );
  }
}

function watchJobCancellation(
  jobId: string,
  session: ItemMetadataRefreshSession & { controller: AbortController },
): () => void {
  const timer = setInterval(() => {
    void (async () => {
      if (session.signal.aborted) return;
      if (await isBackgroundWorkJobCancelled(jobId)) {
        session.controller.abort();
      }
    })();
  }, CANCEL_POLL_MS);
  if (typeof timer.unref === "function") timer.unref();
  return () => clearInterval(timer);
}

export async function executeMetadataRefreshJob(
  job: BackgroundWorkJobRow,
  payload: MetadataRefreshJobPayload,
): Promise<void> {
  if (await isBackgroundWorkJobCancelled(job.id)) {
    await finishItemMetadataRefresh(payload.itemId, payload.generation);
    throw new BackgroundWorkAbandonedError("cancelled");
  }

  const adopted = await adoptItemMetadataRefreshOnWorker(
    payload.itemId,
    payload.generation,
  );
  if (!adopted) {
    throw new BackgroundWorkAbandonedError(
      "superseded",
      `Metadata refresh superseded for item ${payload.itemId} generation ${payload.generation}`,
    );
  }

  const stopWatch = watchJobCancellation(job.id, adopted);
  const jobTimeout = setTimeout(() => {
    if (!adopted.signal.aborted) {
      metadataRefreshLog.warn(
        `Job timeout after ${METADATA_JOB_TIMEOUT_MS}ms for item ${payload.itemId}`,
      );
      adopted.controller.abort();
    }
  }, METADATA_JOB_TIMEOUT_MS);
  if (typeof jobTimeout.unref === "function") jobTimeout.unref();

  let stored = false;
  let abandoned: BackgroundWorkAbandonedError | null = null;
  try {
    await prepareItemForMetadataRefresh(payload);
    const platform = resolveGameMetadataPlatform(
      undefined,
      payload.shelfName,
      payload.shelfType as Type,
    );
    const result = await fetchAndStoreMetadata(
      payload.itemId,
      payload.lookupQuery,
      payload.shelfType as Type,
      payload.barcode || undefined,
      payload.forceRefresh ?? true,
      platform,
      payload.bypassMetadataCache ?? true,
      true,
      payload.shelfName,
      adopted,
      {
        discoverAllEligibleProviders:
          payload.discoverAllEligibleProviders ?? false,
      },
    );
    stored = Boolean(result);
    if (adopted.signal.aborted && !stored) {
      abandoned = new BackgroundWorkAbandonedError("cancelled");
    }
    if (!stored && !adopted.signal.aborted) {
      metadataRefreshLog.warn(
        `Empty store for item ${payload.itemId} lookup="${payload.lookupQuery}" (providers returned nothing durable)`,
      );
    }
  } catch (error) {
    if (!isAbortError(error)) {
      metadataRefreshLog.error(
        `Worker refresh failed for ${payload.itemId}:`,
        error,
      );
      throw error;
    }
    // Soft timeout / cancel: keep any partial store; finish still clears spinner.
    abandoned = new BackgroundWorkAbandonedError("cancelled");
  } finally {
    clearTimeout(jobTimeout);
    stopWatch();
    await finishItemMetadataRefresh(payload.itemId, payload.generation);
  }

  // Prices run as a separate queue job so metadata spinner can clear first.
  if (stored) {
    await attachSeriesBarcodesAfterMetadata(payload.itemId);
    await enqueuePricesAfterMetadata(payload.itemId);
  }

  if (abandoned && !stored) {
    throw abandoned;
  }
}

export async function executePriceRefreshJob(
  payload: PriceRefreshJobPayload,
): Promise<void> {
  // Prefer live item row over the enqueue-time payload: older jobs omitted
  // printKey, and metadata aliases (EN titles for Lorcast) can land after the
  // price job was queued.
  const item = await prisma.item.findUnique({
    where: { id: payload.id },
    include: { shelf: true, metadata: true },
  });
  const context: ItemPricesContext = item
    ? itemPricesContextFromRecord(item)
    : {
        id: payload.id,
        barcode: payload.barcode,
        name: payload.name,
        metadataId: payload.metadataId,
        metadataTitle: payload.metadataTitle,
        metadataAliases: payload.metadataAliases,
        metadataReleaseDate: payload.metadataReleaseDate,
        metadataPlatformKey: payload.metadataPlatformKey,
        metadataExternalIds: payload.metadataExternalIds,
        metadataBarcodes: payload.metadataBarcodes,
        metadataFacts:
          payload.metadataFacts as ItemPricesContext["metadataFacts"],
        shelfType: payload.shelfType,
        shelfName: payload.shelfName,
        printKey: payload.printKey,
        language: payload.language,
      };

  const controller = new AbortController();
  try {
    const result = await withTimeout(
      runWithJobAbortSignal(controller.signal, () =>
        refreshItemPricesFromContext(context, {
          force: payload.force,
          signal: controller.signal,
        }),
      ),
      PRICE_JOB_TIMEOUT_MS,
      () => {
        priceRefreshLog.warn(
          `Job timeout after ${PRICE_JOB_TIMEOUT_MS}ms for item ${payload.id}`,
        );
        controller.abort();
      },
    );
    if (result === undefined) {
      // Timed out: keep whatever offers were already persisted; free the slot.
      // AbortSignal stops further Flare/HTTP work (ALS + concurrency gate).
      return;
    }

    if (payload.shelfType === "books" && payload.barcode) {
      await attachSeriesBarcodesAfterMetadata(payload.id);
    }
  } catch (error) {
    if (isAbortError(error)) {
      return;
    }
    throw error;
  }
}

export type ExecuteBackgroundWorkOptions = {
  /** Interruption venue du worker (échéance du drain de rechargement). */
  signal?: AbortSignal;
};

/**
 * Lance `work` sous annulation coopérative (sonde de la ligne + ALS HTTP) :
 * annulé → retour silencieux (le worker voit la ligne `cancelled`) ;
 * interrompu par le worker → `BackgroundWorkInterruptedError`.
 */
async function runJobCancellable(
  job: BackgroundWorkJobRow,
  options: ExecuteBackgroundWorkOptions | undefined,
  work: (signal: AbortSignal) => Promise<void>,
): Promise<void> {
  const outcome = await runCancellableJob(job.id, work, {
    isCancelled: isBackgroundWorkJobCancelled,
    pollMs: CANCEL_POLL_MS,
    signal: options?.signal,
  });
  if (outcome.status === "aborted") {
    throw new BackgroundWorkInterruptedError(
      `job ${job.id} interrupted by the worker`,
    );
  }
}

export async function executeBackgroundWorkJob(
  job: BackgroundWorkJobRow,
  options?: ExecuteBackgroundWorkOptions,
): Promise<void> {
  const payload = job.payload as unknown;

  if (job.kind === BACKGROUND_WORK_KIND.metadataRefresh) {
    await executeMetadataRefreshJob(job, payload as MetadataRefreshJobPayload);
    return;
  }

  if (job.kind === BACKGROUND_WORK_KIND.priceRefresh) {
    await executePriceRefreshJob(payload as PriceRefreshJobPayload);
    return;
  }

  if (job.kind === BACKGROUND_WORK_KIND.catalogueExtract) {
    await executeFoilExtractJob(
      job,
      payload as CatalogueExtractJobPayload,
      options,
    );
    return;
  }

  if (job.kind === BACKGROUND_WORK_KIND.apkStoreFetch) {
    await executeApkStoreFetchJob(
      job,
      payload as ApkStoreFetchJobPayload,
      options,
    );
    return;
  }

  if (job.kind === BACKGROUND_WORK_KIND.titleIdfRebuild) {
    const { rebuildTokenCorpusIndex } =
      await import("@/core/enrich/titles/tokenCorpusRebuild");
    const result = await rebuildTokenCorpusIndex();
    const top = result.top.map(({ token, df }) => `${token}:${df}`).join(", ");
    titleIdfLog.info(
      `${result.docCount} titres, ${result.tokenCount} jetons → ${result.filePath}${top ? ` (${top})` : ""}`,
    );
    return;
  }

  if (job.kind === BACKGROUND_WORK_KIND.providerItemAudit) {
    await executeProviderItemAuditJob(job, options);
    return;
  }

  if (job.kind === BACKGROUND_WORK_KIND.webArchive) {
    await executeWebArchiveJob(job, options);
    return;
  }

  // Le registre ne se charge que pour une Sync (ou une sorte inconnue).
  const { catalogSyncPayloadOf } =
    await import("@/core/collect/jobs/legacyCatalogKinds");
  const syncPayload = catalogSyncPayloadOf(job);
  if (syncPayload) {
    await executeCatalogProviderSyncJob(job, syncPayload, options);
    return;
  }

  throw new Error(`Unknown background work kind: ${job.kind}`);
}

/**
 * Sync d'un catalogue par son provider. `catalogPayload` :
 * `{ providerId, auto?, only?, skip?, langs?, limit? }`.
 */
async function executeCatalogProviderSyncJob(
  job: BackgroundWorkJobRow,
  catalogPayload: Record<string, unknown>,
  options?: ExecuteBackgroundWorkOptions,
): Promise<void> {
  const providerId =
    typeof catalogPayload.providerId === "string"
      ? catalogPayload.providerId.trim()
      : "";
  if (!providerId) throw new Error("catalogProviderSync requires providerId");
  const { getCatalogProviderModule } = await import("@/core/catalog/catalog");
  const { catalogRefreshOptsFromPayload } =
    await import("@/lib/admin/catalogRefreshOpts");
  const mdl = getCatalogProviderModule(providerId);
  if (!mdl?.catalog) {
    throw new Error(`No catalog hooks for provider ${providerId}`);
  }
  // Heartbeat like foilExtract — Bandai/dbscards crawls outlive the 30 min
  // stale window and used to flip running→pending while still working.
  const stopHeartbeat = startLockHeartbeat(job.id);

  /*
      Admin Logs polls `data/<pack>/logs/foil-extract.log`. The enqueue route
      only seeds « waiting for worker… » — tee console into that file so Sync
      progress (scryfall-faces, seed, …) is visible like legacy foilExtract.
    */
  const { cataloguePackInfo } = await import("@/lib/admin/cataloguePacks");
  const extractTarget = cataloguePackInfo(mdl.catalog.dataPack)?.extractTarget;
  const {
    appendCatalogueExtractLog,
    appendCatalogueExtractLogSync,
    catalogueLogLineForProvider,
  } = await import("@/lib/admin/catalogueExtractLog");
  const { catalogProviderIdsForDataPack } =
    await import("@/providers/shared/packOwner");
  const sharedLog =
    catalogProviderIdsForDataPack(mdl.catalog.dataPack).length > 1;
  const { withConsoleTee } = await import("@/lib/admin/catalogueExtractRunner");

  // Hôtes coupés pendant un refresh qui a échoué.
  let failedCuts: CatalogSyncResume | null = null;

  const runRefresh = async (signal: AbortSignal) => {
    const { ensurePackClient } = await import("@/lib/admin/catalogueClient");
    const refreshOpts = catalogRefreshOptsFromPayload(catalogPayload);
    const { runWithSyncReport } = await import("@/lib/http/syncReport");
    const { runWithProbeAbsences } = await import("@/lib/http/probeAbsences");
    const { packProbeAbsencesPath } = await import("@/lib/packPaths");
    const syncStartedAt = Date.now();
    // Relevé des sites sur toute la Sync, prix Coleka compris (ADR-057) ;
    // celui du refresh y est imbriqué, ce relevé-ci le complète.
    const {
      result: { resume },
      sources,
    } = await runWithSyncReport(() =>
      // Sondes répondues absentes : retenues d'une Sync à l'autre (ADR-057).
      runWithProbeAbsences(
        packProbeAbsencesPath(mdl.catalog!.dataPack),
        async () => {
          // Client du jeu d'abord (APK du store, client CDN… — ADR-026) :
          // l'extract qui suit a son binaire. Dans le relevé, pour qu'un
          // téléchargement en panne s'y voie.
          await ensurePackClient(mdl.catalog!.dataPack, {
            onLog: (line) => rawLog.info(line),
            signal,
          });
          throwIfJobAborted(signal);
          const refreshed = await runWithCatalogSyncResumeScope(
            () => mdl.catalog!.refresh({ ...refreshOpts, signal }),
            (cuts) => {
              failedCuts = cuts;
            },
          );
          throwIfJobAborted(signal);
          // Prix Coleka déclarés par les modules du pack (ADR-056) : après le
          // refresh, qui écrit les relevés dont certaines cibles dépendent.
          const { syncDeclaredColekaPrices } =
            await import("@/providers/shared/coleka/priceSync");
          for (const line of await syncDeclaredColekaPrices(
            mdl.catalog!.dataPack,
            {
              signal,
              only: refreshOpts.only,
            },
          )) {
            rawLog.info(line);
          }
          // Liens entre cartes déclarés par les modules du pack (ADR-060) :
          // reconstruits sur le corpus que le refresh vient d'écrire.
          const { syncDeclaredCardRelations } =
            await import("@/providers/shared/cardCatalogue/relationsSync");
          for (const line of await syncDeclaredCardRelations(
            mdl.catalog!.dataPack,
            { signal, only: refreshOpts.only },
          )) {
            rawLog.info(line);
          }
          return refreshed;
        },
      ),
    );
    const { replaceLastRunSources } =
      await import("@/providers/shared/catalogCorpus");
    replaceLastRunSources(mdl.catalog!.dataPack, sources, syncStartedAt);
    // Annulé pendant la dernière étape : pas de propagation d'une Sync à moitié.
    throwIfJobAborted(signal);
    await enqueueCatalogSyncResume({
      jobId: job.id,
      userId: job.userId,
      providerId,
      payload: catalogPayload,
      resume,
    });
    // Corpus densified → soft-refresh shelf items sharing those printKeys.
    const { enqueuePrintCatalogPropagate } =
      await import("@/core/collect/jobs/printCatalogPropagate");
    const n = await enqueuePrintCatalogPropagate({ providerId });
    await mergeBackgroundWorkJobPayload(job.id, {
      propagatedItemCount: n,
    });
    if (n > 0) {
      catalogProviderSyncLog.info(
        `${providerId}: propagated soft refresh to ${n} shelf item(s)`,
      );
    }
    // Items manuels que la Sync permet désormais de relier (P0 §5).
    const { runCatalogAutoLink } =
      await import("@/core/collect/jobs/catalogAutoLink");
    const linkResult = await runCatalogAutoLink({ providerId });
    await mergeBackgroundWorkJobPayload(job.id, {
      catalogLinkedItemCount: linkResult.linked,
      catalogLinkProposalCount: linkResult.proposed,
    });
    if (linkResult.linked > 0 || linkResult.proposed > 0) {
      catalogProviderSyncLog.info(
        `${providerId}: linked ${linkResult.linked} manual item(s), ${linkResult.proposed} proposal(s)`,
      );
    }
  };

  // Dernier essai perdu à cause du réseau : la même Sync revient plus tard. Les
  // essais d'avant sont rejoués par la file. `signal` = annulation ou arrêt.
  const runRefreshOrResumeLater = async (signal: AbortSignal) => {
    try {
      await runRefresh(signal);
    } catch (error) {
      if (!signal.aborted && job.attempts >= BACKGROUND_WORK_MAX_ATTEMPTS) {
        await enqueueCatalogSyncResume({
          jobId: job.id,
          userId: job.userId,
          providerId,
          payload: catalogPayload,
          resume: resumeAfterFailedSync(error, failedCuts),
        }).catch((queueError: unknown) =>
          catalogProviderSyncLog.warn(
            `${providerId}: reprise non programmée — ${queueError instanceof Error ? queueError.message : String(queueError)}`,
          ),
        );
      }
      throw error;
    }
  };

  try {
    if (extractTarget) {
      await appendCatalogueExtractLog(
        extractTarget,
        `status=running jobId=${job.id} provider=${providerId}`,
      );
      try {
        let cancelled = false;
        await runJobCancellable(job, options, async (signal) => {
          try {
            await withConsoleTee(
              (line) =>
                appendCatalogueExtractLogSync(
                  extractTarget,
                  catalogueLogLineForProvider(line, providerId, sharedLog),
                ),
              () => runRefreshOrResumeLater(signal),
            );
          } catch (err) {
            if (signal.aborted) cancelled = true;
            throw err;
          }
        });
        if (cancelled || (await isBackgroundWorkJobCancelled(job.id))) {
          await appendCatalogueExtractLog(extractTarget, "status=cancelled");
        } else {
          await appendCatalogueExtractLog(extractTarget, "status=done");
        }
      } catch (err) {
        if (isBackgroundWorkInterruptedError(err)) {
          await appendCatalogueExtractLog(
            extractTarget,
            "status=interrupted (rechargement du worker — reprise en attente)",
          );
          throw err;
        }
        await appendCatalogueExtractLog(extractTarget, "status=failed");
        await appendCatalogueExtractLog(
          extractTarget,
          err instanceof Error ? err.message : String(err),
        );
        throw err;
      }
    } else {
      await runJobCancellable(job, options, runRefreshOrResumeLater);
    }
  } finally {
    stopHeartbeat();
  }
}

/**
 * Audit des sources sur des objets réels : long (des centaines d'appels
 * réseau), donc battement de verrou et annulation comme l'extract.
 */
async function executeProviderItemAuditJob(
  job: BackgroundWorkJobRow,
  options?: ExecuteBackgroundWorkOptions,
): Promise<void> {
  const stopHeartbeat = startLockHeartbeat(job.id);
  try {
    await runJobCancellable(job, options, async (signal) => {
      const { runProviderItemAudit } =
        await import("@/core/catalog/providerItemAudit");
      const report = await runProviderItemAudit({
        signal,
        onProgress: (line) => providerAuditLog.info(line),
      });
      providerAuditLog.info(
        `${report.items} objets, ${report.rows.length} appels, ${report.summary.length} sources`,
      );
    });
  } finally {
    stopHeartbeat();
  }
}

/** Une tranche d'archivage, puis la suivante en file, jusqu'à l'arrêt. */
async function executeWebArchiveJob(
  job: BackgroundWorkJobRow,
  options?: ExecuteBackgroundWorkOptions,
): Promise<void> {
  const stopHeartbeat = startLockHeartbeat(job.id);
  try {
    await runJobCancellable(job, options, async (signal) => {
      const { runArchiveJob } =
        await import("@/providers/shared/wayback/archiveRun");
      const { PROVIDER_MODULES } = await import("@/core/catalog/catalog");
      const slice = await runArchiveJob(
        PROVIDER_MODULES.flatMap(({ info }) => info.archiveSites ?? []),
        { signal, onProgress: (line) => webArchiveLog.info(line) },
      );
      webArchiveLog.info(
        `${slice.sent} envoyées, ${slice.archived} archivées, ${slice.refused} refusées`,
      );
      // Arrêté pendant la tranche : ne pas se remettre en file.
      throwIfJobAborted(signal);
      if (await isBackgroundWorkJobCancelled(job.id)) return;
      await enqueueBackgroundWorkJob({
        kind: BACKGROUND_WORK_KIND.webArchive,
        payload: {},
        userId: job.userId,
        runAfter: new Date(Date.now() + slice.resumeInMs),
      });
    });
  } finally {
    stopHeartbeat();
  }
}

/**
 * Store APK fetch → on a new version, chain the pack's foil extract.
 * Heartbeats like the foil job: a slow mirror download can outlive the
 * default stale-running window.
 */
async function executeApkStoreFetchJob(
  job: BackgroundWorkJobRow,
  payload: ApkStoreFetchJobPayload,
  options?: ExecuteBackgroundWorkOptions,
): Promise<void> {
  const pack = String(payload?.pack ?? "").trim();
  const { cataloguePackInfo } = await import("@/lib/admin/cataloguePacks");
  const info = cataloguePackInfo(pack);
  if (!info?.androidPackageId) {
    throw new Error(`apkStoreFetch: no androidPackageId for pack ${pack}`);
  }

  const stopHeartbeat = startLockHeartbeat(job.id);

  try {
    await runJobCancellable(job, options, async (signal) => {
      const { fetchStoreApksForPack } =
        await import("@/lib/admin/apkStoreFetch");
      const result = await fetchStoreApksForPack(pack, {
        force: payload?.force,
        signal,
        onLog: (line) => process.stdout.write(`[ApkStore ${pack}] ${line}\n`),
      });
      if (result.status === "unavailable") {
        throw new Error(`apkStoreFetch ${pack}: ${result.reason}`);
      }
      if (result.status === "updated") {
        await enqueueBackgroundWorkJob({
          kind: BACKGROUND_WORK_KIND.catalogueExtract,
          userId: job.userId,
          payload: { target: info.extractTarget },
          replaceOpenForKind: true,
          replaceOpenPayloadMatch: {
            path: ["target"],
            equals: info.extractTarget,
          },
        });
        process.stdout.write(
          `[ApkStore ${pack}] versionCode=${result.versionCode} → foil extract enqueued\n`,
        );
      }
    });
  } finally {
    stopHeartbeat();
  }
}

async function stampFoilExtractFailure(
  pack: string,
  jobId: string,
  message: string,
): Promise<void> {
  try {
    const { appendCatalogueExtractLog, beginCatalogueExtractLog } =
      await import("@/lib/admin/catalogueExtractLog");
    const { readCatalogueExtractLog } =
      await import("@/lib/admin/catalogueExtractLog");
    const { isCatalogueExtractTarget } =
      await import("@/lib/admin/catalogueExtractRunner");
    if (!isCatalogueExtractTarget(pack)) return;
    const typed = pack;
    const existing = await readCatalogueExtractLog(typed, {
      after: 0,
      maxBytes: 64,
    });
    // Keep any scrape tail already on disk — only seed a fresh header when empty.
    if (!existing.exists || existing.size === 0) {
      await beginCatalogueExtractLog(typed, [`jobId=${jobId}`]);
    }
    await appendCatalogueExtractLog(typed, `status=failed`);
    await appendCatalogueExtractLog(typed, message);
  } catch {
    /* log must not mask the real failure */
  }
}

async function executeFoilExtractJob(
  job: BackgroundWorkJobRow,
  payload: CatalogueExtractJobPayload,
  options?: ExecuteBackgroundWorkOptions,
): Promise<void> {
  const rawTarget = String(payload?.target ?? "").trim();
  const target = normalizeCatalogueExtractTarget(rawTarget);
  if (!target) {
    const message = `Invalid foil extract target: ${rawTarget || "(empty)"}`;
    if (rawTarget) await stampFoilExtractFailure(rawTarget, job.id, message);
    throw new Error(message);
  }

  const stopHeartbeat = startLockHeartbeat(job.id);

  const logTail: string[] = [];
  // The extract runs in-process and its Unity phases are CPU-synchronous: the
  // interval above can starve for >30 min, which made the janitor abandon jobs
  // that were still writing files. Log lines are emitted from inside the
  // pipeline, so a throttled touch here beats even when timers cannot.
  let lastLogTouch = 0;
  let touchChain: Promise<unknown> = Promise.resolve();
  const writeLog = (line: string) => {
    const now = Date.now();
    // Touch every ~15s on log activity (awaited chain — fire-and-forget was
    // dropped under Prisma pool pressure during AssetManifest storms).
    if (now - lastLogTouch >= FOIL_LOCK_HEARTBEAT_MS / 4) {
      lastLogTouch = now;
      touchChain = touchChain
        .then(() => touchBackgroundWorkJobLock(job.id))
        .catch(() => false);
    }
    logTail.push(line);
    if (logTail.length > 40) logTail.shift();
    // Do not use console.* here: runCatalogueExtractCommand tees console, and
    // console → onLog → console would recurse until stack overflow.
    if (logTail.length % 20 === 0) {
      process.stdout.write(`[FoilExtract ${target}] ${line}\n`);
    }
    const step = parseCatalogueCheckpointStep(line);
    if (step) {
      mergeCatalogueExtractCompletedStep(job.id, step).catch((error) => {
        rawLog.warn(`checkpoint ${step} not saved for ${job.id}:`, error);
      });
    }
  };

  const explicitScope =
    payload?.scope != null && String(payload.scope).trim() !== ""
      ? normalizeCatalogueExtractScope(payload.scope)
      : undefined;
  const runExtract = (signal: AbortSignal) =>
    runCatalogueExtractCommand(target, {
      signal,
      timeoutMs: explicitScope
        ? catalogueExtractTimeoutMs(target, explicitScope)
        : undefined,
      onLog: writeLog,
      logHeader: [`jobId=${job.id}`],
      scope: explicitScope,
      completedSteps: Array.isArray(payload?.completedSteps)
        ? payload.completedSteps.filter(
            (value): value is string => typeof value === "string",
          )
        : undefined,
      auto: payload?.auto === true,
      forceApk: payload?.forceApk === true,
    });

  try {
    await runJobCancellable(job, options, runExtract);
  } catch (error) {
    if (isBackgroundWorkInterruptedError(error)) throw error;
    const tail = logTail.slice(-8).join("\n");
    const message = error instanceof Error ? error.message : String(error);
    await stampFoilExtractFailure(
      target,
      job.id,
      tail ? `${message}\n---\n${tail}` : message,
    );
    throw new Error(tail ? `${message}\n---\n${tail}` : message);
  } finally {
    stopHeartbeat();
  }
}

/**
 * Une étape coupée par un hôte a demandé une reprise : la même Sync revient
 * dans la file pour l'heure où l'hôte rouvre. Une seule à la fois par
 * provider — une Sync déjà en attente (clic admin, reprise précédente) suffit.
 */
async function enqueueCatalogSyncResume(input: {
  jobId: string;
  userId: string | null;
  providerId: string;
  payload: Record<string, unknown>;
  resume: CatalogSyncResume | null;
}): Promise<void> {
  if (!input.resume) return;
  const plan = planCatalogSyncResume({
    payload: input.payload,
    resume: input.resume,
  });
  if (!plan) {
    catalogProviderSyncLog.warn(
      `${input.providerId}: reprise abandonnée après ` +
        `${String(input.payload.resumeAttempt ?? 0)} tentative(s) — ${input.resume.reasons.join(" ; ")}`,
    );
    return;
  }
  const waiting = await prisma.backgroundWorkJob.findFirst({
    where: {
      id: { not: input.jobId },
      kind: BACKGROUND_WORK_KIND.catalogProviderSync,
      status: BACKGROUND_WORK_STATUS.pending,
      payload: { path: ["providerId"], equals: input.providerId },
    },
    select: { id: true },
  });
  if (waiting) {
    catalogProviderSyncLog.info(
      `${input.providerId}: reprise inutile, une Sync attend déjà (${waiting.id})`,
    );
    return;
  }
  await enqueueBackgroundWorkJob({
    kind: BACKGROUND_WORK_KIND.catalogProviderSync,
    payload: plan.payload as Prisma.InputJsonValue,
    userId: input.userId,
    runAfter: plan.runAfter,
  });
  catalogProviderSyncLog.info(
    `${input.providerId}: reprise programmée à ` +
      `${plan.runAfter.toISOString()} (tentative ${String(plan.payload.resumeAttempt)}) — ${input.resume.reasons.join(" ; ")}`,
  );
}
