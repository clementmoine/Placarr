/**
 * Un job de la file marqué `cancelled` s'arrête pendant qu'il tourne
 * (ADR-003, addendum 2026-11-23) — la Sync catalogue n'avait aucune
 * annulation : « Annuler » dans l'admin laissait la moisson aller au bout.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getJobAbortSignal } from "@/lib/http/jobAbort";
import type { ProviderCatalogRefreshOpts } from "@/types/providerModule";

const h = vi.hoisted(() => ({
  cancelled: false,
  refresh: vi.fn(),
  ensurePackClient: vi.fn(),
  enqueuePrintCatalogPropagate: vi.fn(),
  runCatalogAutoLink: vi.fn(),
  enqueue: vi.fn(),
  findWaiting: vi.fn(),
  touchLock: vi.fn(),
}));

vi.mock("@/core/collect/jobs/workQueue", () => ({
  BACKGROUND_WORK_KIND: {
    metadataRefresh: "metadataRefresh",
    priceRefresh: "priceRefresh",
    catalogProviderSync: "catalogProviderSync",
    catalogueExtract: "foilExtract",
    apkStoreFetch: "apkStoreFetch",
  },
  BACKGROUND_WORK_STATUS: { pending: "pending", running: "running" },
  enqueueBackgroundWorkJob: h.enqueue,
  isBackgroundWorkJobCancelled: vi.fn(async () => h.cancelled),
  // Promesse neuve : vitest marque « traitées » celles que rend un vi.fn().
  touchBackgroundWorkJobLock: async () => h.touchLock(),
  mergeBackgroundWorkJobPayload: vi.fn(async () => undefined),
  mergeCatalogueExtractCompletedStep: vi.fn(async () => undefined),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: { backgroundWorkJob: { findFirst: h.findWaiting } },
}));

vi.mock("@/core/catalog/catalog", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getCatalogProviderModule: () => ({
    catalog: { dataPack: "test/pack", refresh: h.refresh },
  }),
}));

vi.mock("@/lib/admin/cataloguePacks", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  cataloguePackInfo: () => null,
}));

vi.mock("@/lib/admin/catalogueClient", () => ({
  ensurePackClient: h.ensurePackClient,
}));

vi.mock("@/core/collect/jobs/printCatalogPropagate", () => ({
  enqueuePrintCatalogPropagate: h.enqueuePrintCatalogPropagate,
}));

vi.mock("@/core/collect/jobs/catalogAutoLink", () => ({
  runCatalogAutoLink: h.runCatalogAutoLink,
}));

import { syncReportActive } from "@/lib/http/syncReport";
import { noteHostCut, withSyncStep } from "@/lib/http/syncResume";
import { isBackgroundWorkInterruptedError } from "./workJobOutcome";
import { executeBackgroundWorkJob } from "./workRunner";
import type { BackgroundWorkJobRow } from "./workQueue";

const job = {
  id: "job-sync",
  kind: "catalogProviderSync",
  payload: { providerId: "testpack" },
  attempts: 1,
  itemId: null,
  userId: null,
} as unknown as BackgroundWorkJobRow;

/** A harvest step that only ends when the job is aborted. */
async function harvestUntilAborted(
  opts?: ProviderCatalogRefreshOpts,
): Promise<void> {
  const signal = opts?.signal;
  if (!signal) throw new Error("refresh got no signal");
  // HTTP reads the ALS — same signal.
  if (getJobAbortSignal() !== signal) throw new Error("ALS not set");
  await new Promise<void>((_, reject) => {
    if (signal.aborted) {
      reject(signal.reason);
      return;
    }
    signal.addEventListener("abort", () => reject(signal.reason), {
      once: true,
    });
  });
}

describe("executeBackgroundWorkJob — catalogProviderSync cancellation", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    h.cancelled = false;
    h.refresh.mockReset();
    h.ensurePackClient.mockReset().mockResolvedValue({ status: "none" });
    h.enqueuePrintCatalogPropagate.mockReset().mockResolvedValue(0);
    h.runCatalogAutoLink
      .mockReset()
      .mockResolvedValue({ linked: 0, proposed: 0 });
    h.enqueue.mockReset().mockResolvedValue({ id: "job-resume" });
    h.findWaiting.mockReset().mockResolvedValue(null);
    h.touchLock.mockReset().mockResolvedValue(true);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("stops the running refresh once the job is marked cancelled", async () => {
    h.refresh.mockImplementation(harvestUntilAborted);
    const run = executeBackgroundWorkJob(job);
    await vi.waitFor(() => expect(h.refresh).toHaveBeenCalled());
    await vi.advanceTimersByTimeAsync(2_000);
    h.cancelled = true;
    await vi.advanceTimersByTimeAsync(4_000);
    await expect(run).resolves.toBeUndefined();
    // Cancelled mid-run: no shelf propagation of a half Sync.
    expect(h.enqueuePrintCatalogPropagate).not.toHaveBeenCalled();
    expect(h.runCatalogAutoLink).not.toHaveBeenCalled();
  });

  it("links manual shelf items once a Sync completes", async () => {
    h.refresh.mockResolvedValue(undefined);
    await executeBackgroundWorkJob(job);
    expect(h.runCatalogAutoLink).toHaveBeenCalledWith({
      providerId: "testpack",
    });
  });

  // 2026-12-28 : un battement refusé par une base trop lente (« Connection
  // terminated due to connection timeout ») arrêtait tout le worker.
  it("survives a heartbeat the database refuses", async () => {
    const orphans: unknown[] = [];
    const onOrphan = (error: unknown) => orphans.push(error);
    process.on("unhandledRejection", onOrphan);
    try {
      h.touchLock.mockRejectedValue(new Error("connection timeout"));
      h.refresh.mockImplementation(
        () => new Promise<void>((done) => setTimeout(done, 130_000)),
      );
      const run = executeBackgroundWorkJob(job);
      await vi.waitFor(() => expect(h.refresh).toHaveBeenCalled());
      await vi.advanceTimersByTimeAsync(130_000);
      await expect(run).resolves.toBeUndefined();
      vi.useRealTimers();
      await new Promise((done) => setImmediate(done));
      expect(h.touchLock.mock.calls.length).toBeGreaterThanOrEqual(3);
      expect(orphans).toEqual([]);
    } finally {
      process.off("unhandledRejection", onOrphan);
    }
  });

  it("hands the game client step the job signal", async () => {
    h.refresh.mockResolvedValue(undefined);
    await executeBackgroundWorkJob(job);
    const opts = h.ensurePackClient.mock.calls[0]?.[1] as {
      signal?: AbortSignal;
    };
    expect(opts.signal).toBeInstanceOf(AbortSignal);
  });

  it("asks for the game client inside the Sync report", async () => {
    let reported = false;
    h.ensurePackClient.mockImplementation(async () => {
      reported = syncReportActive();
      return { status: "unavailable", reason: "mirror down" };
    });
    h.refresh.mockResolvedValue(undefined);
    await executeBackgroundWorkJob(job);
    expect(reported).toBe(true);
    expect(h.refresh).toHaveBeenCalled();
  });

  it("reports a worker interruption (drain deadline) as interrupted", async () => {
    h.refresh.mockImplementation(harvestUntilAborted);
    const outer = new AbortController();
    const run = executeBackgroundWorkJob(job, { signal: outer.signal });
    await vi.waitFor(() => expect(h.refresh).toHaveBeenCalled());
    outer.abort(new Error("drain deadline"));
    const error = await run.catch((e: unknown) => e);
    expect(isBackgroundWorkInterruptedError(error)).toBe(true);
  });

  it("queues the same Sync for when a cut-off host reopens", async () => {
    // La couche réseau note l'hôte coupé ; le provider n'appelle rien.
    h.refresh.mockImplementation(() =>
      withSyncStep("faces", async () => noteHostCut("cdn.test", 15 * 60_000)),
    );
    const started = Date.now();
    await executeBackgroundWorkJob(job);
    expect(h.enqueue).toHaveBeenCalledTimes(1);
    const queued = h.enqueue.mock.calls[0]?.[0] as {
      kind: string;
      payload: Record<string, unknown>;
      runAfter: Date;
    };
    expect(queued.kind).toBe("catalogProviderSync");
    expect(queued.payload).toEqual({
      providerId: "testpack",
      only: ["faces"],
      auto: true,
      resumeAttempt: 1,
    });
    expect(queued.runAfter.getTime()).toBeGreaterThanOrEqual(
      started + 15 * 60_000,
    );
  });

  it("does not stack a resume on a Sync already waiting", async () => {
    h.findWaiting.mockResolvedValue({ id: "job-admin" });
    h.refresh.mockImplementation(async () => noteHostCut("cdn.test", 0));
    await executeBackgroundWorkJob(job);
    expect(h.enqueue).not.toHaveBeenCalled();
  });

  it("queues nothing when no step asked for a resume", async () => {
    h.refresh.mockResolvedValue(undefined);
    await executeBackgroundWorkJob(job);
    expect(h.enqueue).not.toHaveBeenCalled();
    expect(h.findWaiting).not.toHaveBeenCalled();
  });

  // 2026-12-30 : une coupure réseau de vingt minutes a perdu sept Syncs, dont
  // les trois essais tenaient en cinq minutes.
  describe("when the Sync fails on an unreachable host", () => {
    const dnsDown = Object.assign(
      new Error("getaddrinfo ENOTFOUND host.test"),
      { code: "ENOTFOUND" },
    );
    const lastTry = {
      ...job,
      attempts: 3,
      payload: { providerId: "testpack", only: ["x"] },
    } as BackgroundWorkJobRow;

    it("queues the same Sync for later after the last try", async () => {
      h.refresh.mockRejectedValue(dnsDown);
      const started = Date.now();
      await expect(executeBackgroundWorkJob(lastTry)).rejects.toBe(dnsDown);
      expect(h.enqueue).toHaveBeenCalledTimes(1);
      const queued = h.enqueue.mock.calls[0]?.[0] as {
        payload: Record<string, unknown>;
        runAfter: Date;
      };
      expect(queued.payload).toEqual({
        providerId: "testpack",
        only: ["x"],
        auto: true,
        resumeAttempt: 1,
      });
      expect(queued.runAfter.getTime()).toBeGreaterThanOrEqual(
        started + 15 * 60_000,
      );
    });

    it("keeps the cut noted before a provider's own error", async () => {
      h.refresh.mockImplementation(async () => {
        noteHostCut("cdn.test", 60 * 60_000);
        throw new Error("version introuvable");
      });
      await expect(executeBackgroundWorkJob(lastTry)).rejects.toThrow(
        "version introuvable",
      );
      expect(h.enqueue).toHaveBeenCalledTimes(1);
    });

    it("leaves the earlier tries to the queue", async () => {
      h.refresh.mockRejectedValue(dnsDown);
      await expect(executeBackgroundWorkJob(job)).rejects.toBe(dnsDown);
      expect(h.enqueue).not.toHaveBeenCalled();
    });

    it("does not resume a failure that is not the network's", async () => {
      h.refresh.mockRejectedValue(new Error("bad JSON"));
      await expect(executeBackgroundWorkJob(lastTry)).rejects.toThrow(
        "bad JSON",
      );
      expect(h.enqueue).not.toHaveBeenCalled();
    });

    it("still reports the Sync's error when the resume cannot be queued", async () => {
      h.refresh.mockRejectedValue(dnsDown);
      h.enqueue.mockRejectedValue(new Error("base coupée"));
      await expect(executeBackgroundWorkJob(lastTry)).rejects.toBe(dnsDown);
    });

    it("does not resume a Sync cancelled while it was failing", async () => {
      h.refresh.mockImplementation(harvestUntilAborted);
      const run = executeBackgroundWorkJob(lastTry);
      await vi.waitFor(() => expect(h.refresh).toHaveBeenCalled());
      h.cancelled = true;
      await vi.advanceTimersByTimeAsync(6_000);
      await expect(run).resolves.toBeUndefined();
      expect(h.enqueue).not.toHaveBeenCalled();
    });
  });
});
