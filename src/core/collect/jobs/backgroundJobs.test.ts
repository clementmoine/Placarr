import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  findManyJobs: vi.fn(),
  findFirstJob: vi.fn(async (): Promise<unknown> => null),
  updateMany: vi.fn(async () => ({ count: 2 })),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    item: { findMany: vi.fn(async () => []) },
    backgroundWorkJob: {
      findMany: h.findManyJobs,
      findFirst: h.findFirstJob,
      updateMany: h.updateMany,
    },
  },
}));
vi.mock("@/core/collect/jobs/workWakeup", () => ({
  notifyWorkAvailable: vi.fn(async () => undefined),
}));
vi.mock("@/core/collect/jobs/metadataRefreshSession", () => ({
  cancelAndClearItemMetadataRefresh: vi.fn(),
  getInMemoryMetadataRefreshItemIds: () => [],
  reconcileOrphanedMetadataRefreshesForUser: vi.fn(async () => undefined),
}));

import {
  cancelAllBackgroundJobsForUser,
  cancelBackgroundJobForUser,
  listBackgroundJobsForUser,
} from "./backgroundJobs";

const STORED_KINDS = [
  "catalogProviderSync",
  "icollectCatalogSync",
  "launchboxIndexSync",
  "nointroIndexSync",
];

type JobQuery = { where: { OR?: { kind?: { in?: string[] } }[] } };

describe("menu des tâches — Sync catalogue", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("montre une ligne de sorte historique comme la Sync de son provider", async () => {
    const createdAt = new Date("2026-12-16T10:00:00Z");
    const row = (id: string, kind: string, payload: unknown) => ({
      id,
      kind,
      status: "pending",
      payload,
      createdAt,
      lockedAt: null,
    });
    h.findManyJobs.mockImplementation(async (query: JobQuery) => {
      const kinds = query.where.OR?.[0]?.kind?.in;
      if (!kinds) return [];
      expect(kinds).toEqual(expect.arrayContaining(STORED_KINDS));
      return [
        row("ancien", "launchboxIndexSync", { tick: true }),
        row("actuel", "catalogProviderSync", { providerId: "launchbox" }),
      ];
    });

    const [legacy, current] = await listBackgroundJobsForUser("u1");

    expect(legacy).toMatchObject({
      id: "ancien",
      kind: "catalogProviderSync",
      name: "LaunchBox",
      cancellable: true,
    });
    expect({ ...legacy, id: "" }).toEqual({ ...current, id: "" });
  });

  it("« Tout annuler » atteint les mêmes sortes que la liste", async () => {
    await cancelAllBackgroundJobsForUser("u1");

    expect(h.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          kind: { in: expect.arrayContaining(STORED_KINDS) },
        }),
      }),
    );
  });
});

describe("menu des tâches — archivage des sources", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.findManyJobs.mockResolvedValue([]);
  });

  it("montre une seule ligne en tête, au même id d'une tranche à l'autre", async () => {
    h.findFirstJob.mockResolvedValueOnce({ createdAt: new Date() });
    h.findManyJobs.mockImplementation(async (query: JobQuery) =>
      query.where.OR?.[0]?.kind?.in
        ? [
            {
              id: "sync",
              kind: "catalogProviderSync",
              status: "pending",
              payload: { providerId: "launchbox" },
              createdAt: new Date(),
              lockedAt: null,
            },
          ]
        : [],
    );
    expect(await listBackgroundJobsForUser("u1")).toMatchObject([
      { id: "webArchive", kind: "webArchive", standing: true },
      { id: "sync" },
    ]);
    h.findManyJobs.mockResolvedValue([]);
    expect(await listBackgroundJobsForUser("u1")).toEqual([]);
  });

  it("s'arrête depuis sa ligne", async () => {
    expect(await cancelBackgroundJobForUser("u1", "webArchive")).toBe(true);
    expect(h.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ kind: "webArchive" }),
      }),
    );
  });

  it("« Tout annuler » n'y touche pas", async () => {
    await cancelAllBackgroundJobsForUser("u1");
    expect(h.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          userId: "u1",
          kind: { notIn: ["webArchive"] },
        }),
      }),
    );
  });
});
