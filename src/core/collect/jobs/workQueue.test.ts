import { beforeEach, describe, expect, it, vi } from "vitest";

import { Prisma } from "@/generated/prisma/client";

import {
  BACKGROUND_WORK_KIND,
  BACKGROUND_WORK_STATUS,
  cancelBackgroundWorkJobById,
  cancelBackgroundWorkJobsForItem,
  cancelBackgroundWorkJobsForUser,
  cancelOpenCatalogueJobsVisibleToUser,
  claimNextBackgroundWorkJob,
  completeBackgroundWorkJob,
  enqueueBackgroundWorkJob,
  failBackgroundWorkJob,
  hasActiveBackgroundWorkJobForItem,
  mergeBackgroundWorkJobPayload,
  readPausedBackgroundWorkKinds,
  recoverStaleRunningBackgroundWorkJobs,
  releaseRunningJobsForWorker,
  resolveWorkerKinds,
  pruneFinishedBackgroundWorkJobs,
  setPausedBackgroundWorkKinds,
  touchBackgroundWorkJobLock,
  WORK_QUEUE_PAUSED_KINDS_SETTING_KEY,
} from "./workQueue";

const h = vi.hoisted(() => ({
  create: vi.fn(),
  updateMany: vi.fn(),
  deleteMany: vi.fn(),
  update: vi.fn(),
  findFirst: vi.fn(),
  findUnique: vi.fn(),
  findMany: vi.fn(),
  queryRaw: vi.fn(),
  notify: vi.fn(),
  settingFindUnique: vi.fn(),
  settingUpsert: vi.fn(),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    backgroundWorkJob: {
      create: h.create,
      updateMany: h.updateMany,
      deleteMany: h.deleteMany,
      update: h.update,
      findFirst: h.findFirst,
      findUnique: h.findUnique,
      findMany: h.findMany,
    },
    setting: { findUnique: h.settingFindUnique, upsert: h.settingUpsert },
    $queryRaw: h.queryRaw,
  },
}));

vi.mock("./workWakeup", () => ({ notifyWorkAvailable: h.notify }));

describe("workQueue", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.create.mockResolvedValue({
      id: "job-1",
      kind: BACKGROUND_WORK_KIND.metadataRefresh,
      status: BACKGROUND_WORK_STATUS.pending,
    });
    h.updateMany.mockResolvedValue({ count: 1 });
    h.findFirst.mockResolvedValue(null);
    h.findUnique.mockResolvedValue({ attempts: 1, status: "running" });
    h.findMany.mockResolvedValue([]);
    h.queryRaw.mockResolvedValue([]);
    h.settingFindUnique.mockResolvedValue(null);
  });

  it("cancels open jobs for the item then inserts a pending row", async () => {
    await enqueueBackgroundWorkJob({
      kind: BACKGROUND_WORK_KIND.metadataRefresh,
      itemId: "item-1",
      userId: "u1",
      replaceOpenForItem: true,
      payload: {
        itemId: "item-1",
        lookupQuery: "Book",
        shelfType: "books",
        shelfName: "Livres",
        generation: 2,
      },
    });

    expect(h.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          itemId: "item-1",
          kind: BACKGROUND_WORK_KIND.metadataRefresh,
        }),
      }),
    );
    expect(h.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ itemId: "item-1" }),
        data: expect.objectContaining({
          status: BACKGROUND_WORK_STATUS.cancelled,
        }),
      }),
    );
    expect(h.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          kind: BACKGROUND_WORK_KIND.metadataRefresh,
          status: BACKGROUND_WORK_STATUS.pending,
          itemId: "item-1",
          userId: "u1",
        }),
      }),
    );
  });

  it("preserves FIFO createdAt when replacing an open item job", async () => {
    const originalCreatedAt = new Date("2026-07-19T10:00:00.000Z");
    h.findFirst.mockResolvedValueOnce({ createdAt: originalCreatedAt });

    await enqueueBackgroundWorkJob({
      kind: BACKGROUND_WORK_KIND.priceRefresh,
      itemId: "item-1",
      replaceOpenForItem: true,
      payload: {
        id: "item-1",
        name: "Voodoo Vince",
        shelfType: "games",
        shelfName: "Xbox",
      },
    });

    expect(h.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          createdAt: originalCreatedAt,
        }),
      }),
    );
  });

  it("claims the next pending job via SKIP LOCKED", async () => {
    h.queryRaw.mockResolvedValueOnce([
      {
        id: "job-2",
        kind: BACKGROUND_WORK_KIND.priceRefresh,
        status: BACKGROUND_WORK_STATUS.running,
      },
    ]);

    const job = await claimNextBackgroundWorkJob("worker-a");
    expect(job?.id).toBe("job-2");
    expect(h.queryRaw).toHaveBeenCalled();
  });

  it("passe un job de prix en tête quand aucun ne tourne, même avec des métadonnées en attente", async () => {
    await claimNextBackgroundWorkJob("worker-a");
    const [strings, ...values] = h.queryRaw.mock.calls[0] as [
      TemplateStringsArray,
      ...unknown[],
    ];
    const query = Prisma.sql(strings, ...values);
    const orderAt = query.sql.indexOf("ORDER BY");
    const before = query.sql.slice(0, orderAt).split("?").length - 1;
    const orderBy = query.sql.slice(orderAt).replace(/\s+/g, " ");
    expect(orderBy).toMatch(
      /ORDER BY CASE WHEN candidate\."kind" = \? AND \( SELECT COUNT\(\*\)::int FROM "BackgroundWorkJob" AS running WHERE running\."status" = \? AND running\."kind" = \? \) < \?::int THEN \?::int/,
    );
    expect(query.values.slice(before, before + 5)).toEqual([
      BACKGROUND_WORK_KIND.priceRefresh,
      BACKGROUND_WORK_STATUS.running,
      BACKGROUND_WORK_KIND.priceRefresh,
      1,
      -1,
    ]);
  });

  it("ne réclame aucun job d'un type mis en pause", async () => {
    h.settingFindUnique.mockResolvedValueOnce({
      value: JSON.stringify([BACKGROUND_WORK_KIND.metadataRefresh]),
    });
    await claimNextBackgroundWorkJob("worker-a");
    const [, ...fragments] = h.queryRaw.mock.calls[0] as [
      TemplateStringsArray,
      ...unknown[],
    ];
    const paused = fragments.find((fragment) =>
      JSON.stringify(fragment).includes("NOT IN"),
    );
    expect(JSON.stringify(paused)).toContain(
      BACKGROUND_WORK_KIND.metadataRefresh,
    );
  });

  it("ne réclame rien quand tous les types demandés sont en pause", async () => {
    h.settingFindUnique.mockResolvedValueOnce({
      value: JSON.stringify([
        BACKGROUND_WORK_KIND.metadataRefresh,
        BACKGROUND_WORK_KIND.priceRefresh,
      ]),
    });
    const job = await claimNextBackgroundWorkJob("worker-a", [
      BACKGROUND_WORK_KIND.metadataRefresh,
      BACKGROUND_WORK_KIND.priceRefresh,
    ]);
    expect(job).toBeNull();
    expect(h.queryRaw).not.toHaveBeenCalled();
  });

  it("lit la pause en ignorant une valeur illisible ou un type inconnu", async () => {
    h.settingFindUnique.mockResolvedValueOnce({ value: "{oops" });
    expect(await readPausedBackgroundWorkKinds()).toEqual([]);
    h.settingFindUnique.mockResolvedValueOnce({
      value: JSON.stringify(["inconnu", BACKGROUND_WORK_KIND.priceRefresh]),
    });
    expect(await readPausedBackgroundWorkKinds()).toEqual([
      BACKGROUND_WORK_KIND.priceRefresh,
    ]);
  });

  it("enregistre la pause sans doublon", async () => {
    await setPausedBackgroundWorkKinds([
      BACKGROUND_WORK_KIND.priceRefresh,
      BACKGROUND_WORK_KIND.priceRefresh,
    ]);
    expect(h.settingUpsert).toHaveBeenCalledWith({
      where: { key: WORK_QUEUE_PAUSED_KINDS_SETTING_KEY },
      create: {
        key: WORK_QUEUE_PAUSED_KINDS_SETTING_KEY,
        value: JSON.stringify([BACKGROUND_WORK_KIND.priceRefresh]),
      },
      update: { value: JSON.stringify([BACKGROUND_WORK_KIND.priceRefresh]) },
    });
  });

  it("claims with an interactive kind filter for pool isolation", async () => {
    h.queryRaw.mockResolvedValueOnce([]);
    await claimNextBackgroundWorkJob("worker-a", [
      BACKGROUND_WORK_KIND.metadataRefresh,
      BACKGROUND_WORK_KIND.priceRefresh,
    ]);
    expect(h.queryRaw).toHaveBeenCalled();
  });

  it("resolves WORKER_KINDS aliases", () => {
    expect(resolveWorkerKinds("interactive")).toEqual([
      BACKGROUND_WORK_KIND.metadataRefresh,
      BACKGROUND_WORK_KIND.priceRefresh,
      BACKGROUND_WORK_KIND.catalogueExtract,
      BACKGROUND_WORK_KIND.apkStoreFetch,
      BACKGROUND_WORK_KIND.catalogProviderSync,
    ]);
    expect(resolveWorkerKinds("catalog")).toEqual([
      BACKGROUND_WORK_KIND.icollectCatalogSync,
      BACKGROUND_WORK_KIND.launchboxIndexSync,
      BACKGROUND_WORK_KIND.nointroIndexSync,
      BACKGROUND_WORK_KIND.catalogProviderSync,
    ]);
    expect(resolveWorkerKinds("all")).toBeNull();
    expect(resolveWorkerKinds(undefined)).toBeNull();
    expect(resolveWorkerKinds("icollect")).toEqual([]);
  });

  it("reports active jobs for orphan reconcile", async () => {
    h.findFirst.mockResolvedValueOnce({ id: "job-3" });
    await expect(hasActiveBackgroundWorkJobForItem("item-9")).resolves.toBe(
      true,
    );
  });

  it("cancels open jobs for an item", async () => {
    await cancelBackgroundWorkJobsForItem("item-1");
    expect(h.updateMany).toHaveBeenCalled();
  });

  it("cancels catalogue Sync jobs visible in the menu (user or system)", async () => {
    h.updateMany.mockResolvedValueOnce({ count: 4 });
    await expect(cancelOpenCatalogueJobsVisibleToUser("user-1")).resolves.toBe(
      4,
    );
    expect(h.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: [{ userId: "user-1" }, { userId: null }],
          kind: {
            in: [
              BACKGROUND_WORK_KIND.catalogueExtract,
              BACKGROUND_WORK_KIND.apkStoreFetch,
              BACKGROUND_WORK_KIND.catalogProviderSync,
              BACKGROUND_WORK_KIND.icollectCatalogSync,
              BACKGROUND_WORK_KIND.launchboxIndexSync,
              BACKGROUND_WORK_KIND.nointroIndexSync,
            ],
          },
        }),
      }),
    );
  });

  it("completes a running job", async () => {
    await completeBackgroundWorkJob("job-1");
    expect(h.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: "job-1",
          status: BACKGROUND_WORK_STATUS.running,
        },
        data: expect.objectContaining({
          status: BACKGROUND_WORK_STATUS.completed,
          lockedBy: null,
        }),
      }),
    );
    const updateArg = h.updateMany.mock.calls[0]?.[0] as {
      data: Record<string, unknown>;
    };
    // Keep lockedAt so locked→finished duration remains measurable.
    expect(updateArg.data).not.toHaveProperty("lockedAt");
  });

  it("retries a failed job when attempts remain", async () => {
    h.findUnique.mockResolvedValueOnce({ attempts: 1, status: "running" });
    await failBackgroundWorkJob("job-1", new Error("boom"));
    expect(h.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: BACKGROUND_WORK_STATUS.pending,
          error: "boom",
        }),
      }),
    );
  });

  it("espace les reprises à mesure que les essais s'accumulent", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-16T12:00:00.000Z"));
    vi.spyOn(Math, "random").mockReturnValue(0);
    const runAfterFor = async (
      attempts: number,
      options?: { retryDelayMs?: number },
    ) => {
      h.update.mockClear();
      h.findUnique.mockResolvedValueOnce({ attempts, status: "running" });
      await failBackgroundWorkJob("job-1", new Error("boom"), options);
      return h.update.mock.calls[0]?.[0].data.runAfter;
    };
    try {
      expect(await runAfterFor(1)).toEqual(
        new Date("2026-12-16T12:00:15.000Z"),
      );
      expect(await runAfterFor(2)).toEqual(
        new Date("2026-12-16T12:01:00.000Z"),
      );
      // Un délai explicite garde la priorité, sans aléa.
      expect(await runAfterFor(2, { retryDelayMs: 5_000 })).toEqual(
        new Date("2026-12-16T12:00:05.000Z"),
      );
    } finally {
      vi.mocked(Math.random).mockRestore();
      vi.useRealTimers();
    }
  });

  it("marks a job failed after max attempts", async () => {
    h.findUnique.mockResolvedValueOnce({ attempts: 3, status: "running" });
    await failBackgroundWorkJob("job-1", new Error("boom"));
    const failUpdate = h.update.mock.calls[0]?.[0] as {
      data: Record<string, unknown>;
    };
    expect(failUpdate.data).not.toHaveProperty("lockedAt");
    expect(h.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: BACKGROUND_WORK_STATUS.failed,
        }),
      }),
    );
  });

  it("touches a running lock for foil heartbeat", async () => {
    h.updateMany.mockResolvedValueOnce({ count: 1 });
    await expect(touchBackgroundWorkJobLock("job-1")).resolves.toBe(true);
    expect(h.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: "job-1",
          status: BACKGROUND_WORK_STATUS.running,
        },
        data: expect.objectContaining({
          lockedAt: expect.any(Date),
        }),
      }),
    );
  });

  it("releases this worker's running jobs on shutdown", async () => {
    h.updateMany.mockResolvedValueOnce({ count: 2 });
    await expect(releaseRunningJobsForWorker("worker-a")).resolves.toBe(2);
    expect(h.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          status: BACKGROUND_WORK_STATUS.running,
          lockedBy: "worker-a",
        },
        data: expect.objectContaining({
          status: BACKGROUND_WORK_STATUS.pending,
          lockedBy: null,
        }),
      }),
    );
  });

  it("requeues a stale foil lock until max attempts, then abandons", async () => {
    h.findMany.mockResolvedValueOnce([
      {
        id: "foil-1",
        kind: BACKGROUND_WORK_KIND.catalogueExtract,
        attempts: 1,
      },
      {
        id: "foil-2",
        kind: BACKGROUND_WORK_KIND.catalogueExtract,
        attempts: 5,
      },
      { id: "meta-1", kind: BACKGROUND_WORK_KIND.metadataRefresh, attempts: 1 },
    ]);
    h.updateMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 1 });

    const result = await recoverStaleRunningBackgroundWorkJobs(60_000);
    expect(result).toEqual({ requeued: 2, abandoned: 1 });

    const abandonedCall = h.updateMany.mock.calls.find((call) => {
      const data = (call[0] as { data: { status: string } }).data;
      return data.status === BACKGROUND_WORK_STATUS.failed;
    });
    expect(abandonedCall?.[0]).toEqual(
      expect.objectContaining({
        where: expect.objectContaining({ id: "foil-2" }),
        data: expect.objectContaining({
          status: BACKGROUND_WORK_STATUS.failed,
          error: expect.stringContaining("Abandoned stale foil"),
        }),
      }),
    );
  });
});

describe("réveil des workers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.updateMany.mockResolvedValue({ count: 1 });
    h.findMany.mockResolvedValue([]);
  });

  const enqueue = (runAfter?: Date) =>
    enqueueBackgroundWorkJob({
      kind: BACKGROUND_WORK_KIND.catalogProviderSync,
      payload: { providerId: "x" },
      runAfter,
    });

  it("annonce un job enfilé à l'heure où il sera prenable", async () => {
    const runAfter = new Date("2026-12-16T13:00:00.000Z");
    h.create.mockResolvedValueOnce({ id: "job", runAfter });
    await enqueue(runAfter);
    expect(h.notify.mock.calls).toEqual([[runAfter]]);
    // Après l'écriture : un réveil plus tôt ne verrait pas le job.
    expect(h.create.mock.invocationCallOrder[0]).toBeLessThan(
      h.notify.mock.invocationCallOrder[0],
    );
  });

  it("annonce la reprise d'un job en échec, pas un échec définitif", async () => {
    h.findUnique.mockResolvedValueOnce({ attempts: 1, status: "running" });
    await failBackgroundWorkJob("job", new Error("boom"));
    expect(h.notify.mock.calls).toEqual([
      [h.update.mock.calls[0][0].data.runAfter],
    ]);

    h.notify.mockClear();
    h.findUnique.mockResolvedValueOnce({ attempts: 3, status: "running" });
    await failBackgroundWorkJob("job", new Error("boom"));
    expect(h.notify).not.toHaveBeenCalled();
  });

  it("annonce les jobs rendus à l'arrêt ou repris à un verrou périmé", async () => {
    await releaseRunningJobsForWorker("worker-a");
    expect(h.notify).toHaveBeenCalledTimes(1);

    h.findMany.mockResolvedValueOnce([
      { id: "a", kind: BACKGROUND_WORK_KIND.metadataRefresh, attempts: 1 },
      { id: "b", kind: BACKGROUND_WORK_KIND.priceRefresh, attempts: 1 },
    ]);
    await recoverStaleRunningBackgroundWorkJobs();
    expect(h.notify).toHaveBeenCalledTimes(2);
  });

  it("annonce ce qui débloque un job déjà en attente : pause levée, annulation", async () => {
    await setPausedBackgroundWorkKinds([]);
    await cancelBackgroundWorkJobById("job");
    await cancelBackgroundWorkJobsForItem("item");
    await cancelBackgroundWorkJobsForUser("user");
    await cancelOpenCatalogueJobsVisibleToUser("user");
    expect(h.notify).toHaveBeenCalledTimes(5);
  });

  it("se tait quand rien n'a changé", async () => {
    h.updateMany.mockResolvedValue({ count: 0 });
    await releaseRunningJobsForWorker("worker-a");
    await recoverStaleRunningBackgroundWorkJobs();
    await cancelBackgroundWorkJobsForItem("item");
    await cancelBackgroundWorkJobById("job");
    expect(h.notify).not.toHaveBeenCalled();
  });
});

describe("mergeBackgroundWorkJobPayload", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.updateMany.mockResolvedValue({ count: 1 });
  });

  it("merges keys onto a running job payload", async () => {
    h.findUnique.mockResolvedValueOnce({
      payload: { providerId: "lorcanatcg" },
      status: BACKGROUND_WORK_STATUS.running,
    });

    const ok = await mergeBackgroundWorkJobPayload("job-sync", {
      propagatedItemCount: 7,
    });
    expect(ok).toBe(true);
    expect(h.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: "job-sync",
          status: BACKGROUND_WORK_STATUS.running,
        }),
        data: expect.objectContaining({
          payload: { providerId: "lorcanatcg", propagatedItemCount: 7 },
        }),
      }),
    );
  });

  it("refuses non-running jobs", async () => {
    h.findUnique.mockResolvedValueOnce({
      payload: { providerId: "lorcanatcg" },
      status: BACKGROUND_WORK_STATUS.completed,
    });
    expect(
      await mergeBackgroundWorkJobPayload("job-done", {
        propagatedItemCount: 1,
      }),
    ).toBe(false);
    expect(h.updateMany).not.toHaveBeenCalled();
  });
});

/**
 * Every pack's extract shares the kind `foilExtract`. An unrestricted "replace
 * the open job of this kind" therefore cancelled a running Lorcana pass because
 * a Pokémon one was queued five seconds later — the Lorcana work was finished
 * and only its status was lost.
 */
describe("replacing an open job of the same kind", () => {
  beforeEach(() => {
    h.updateMany.mockReset();
    h.updateMany.mockResolvedValue({ count: 0 });
    h.create.mockReset();
    h.create.mockResolvedValue({ id: "job" });
  });

  it("only cancels jobs aimed at the same payload target", async () => {
    await enqueueBackgroundWorkJob({
      kind: BACKGROUND_WORK_KIND.catalogueExtract,
      payload: { target: "pokemon", scope: "catalogue" },
      replaceOpenForKind: true,
      replaceOpenPayloadMatch: { path: ["target"], equals: "pokemon" },
    });
    const where = h.updateMany.mock.calls[0]?.[0]?.where;
    expect(where.kind).toBe(BACKGROUND_WORK_KIND.catalogueExtract);
    // A neighbour pack's run must survive.
    expect(where.payload).toEqual({ path: ["target"], equals: "pokemon" });
  });

  it("still sweeps the whole kind when no target is given", async () => {
    // Singleton ticks (catalog index sync) rely on this.
    await enqueueBackgroundWorkJob({
      kind: BACKGROUND_WORK_KIND.catalogueExtract,
      payload: {},
      replaceOpenForKind: true,
    });
    expect(h.updateMany.mock.calls[0]?.[0]?.where?.payload).toBeUndefined();
  });
});

describe("pruneFinishedBackgroundWorkJobs", () => {
  it("deletes only finished jobs older than the retention window", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-15T12:00:00.000Z"));
    h.deleteMany.mockResolvedValue({ count: 42 });

    await expect(pruneFinishedBackgroundWorkJobs()).resolves.toBe(42);

    expect(h.deleteMany).toHaveBeenCalledWith({
      where: {
        status: {
          in: [
            BACKGROUND_WORK_STATUS.completed,
            BACKGROUND_WORK_STATUS.cancelled,
            BACKGROUND_WORK_STATUS.failed,
          ],
        },
        finishedAt: { lt: new Date("2026-12-08T12:00:00.000Z") },
      },
    });
    vi.useRealTimers();
  });
});
