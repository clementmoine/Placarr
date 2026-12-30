import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  isBackgroundWorkJobCancelled: vi.fn().mockResolvedValue(false),
  enqueueBackgroundWorkJob: vi.fn().mockResolvedValue({ id: "price-1" }),
  adoptItemMetadataRefreshOnWorker: vi.fn(),
  finishItemMetadataRefresh: vi.fn().mockResolvedValue(undefined),
  fetchAndStoreMetadata: vi.fn(),
  repairProviderExternalLinksForItem: vi.fn().mockResolvedValue(undefined),
  itemPricesContextFromRecord: vi.fn(),
  itemPricesRefreshForceReason: vi.fn().mockResolvedValue("stale"),
  refreshItemPricesFromContext: vi.fn(),
  prismaItemFindUnique: vi.fn(),
  prismaItemUpdate: vi.fn(),
  catalogModuleForLegacyWorkKind: vi.fn(),
  rebuildTokenCorpusIndex: vi.fn(),
  runProviderItemAudit: vi.fn(),
  runArchiveJob: vi.fn(),
}));

vi.mock("@/core/catalog/catalog", () => ({
  catalogModuleForLegacyWorkKind: h.catalogModuleForLegacyWorkKind,
  PROVIDER_MODULES: [
    { info: { archiveSites: { first: ["annonces.example"] } } },
    { info: {} },
  ],
}));

vi.mock("@/core/collect/jobs/workQueue", () => ({
  BACKGROUND_WORK_KIND: {
    metadataRefresh: "metadataRefresh",
    priceRefresh: "priceRefresh",
    catalogueExtract: "foilExtract",
    titleIdfRebuild: "titleIdfRebuild",
    providerItemAudit: "providerItemAudit",
    webArchive: "webArchive",
  },
  enqueueBackgroundWorkJob: h.enqueueBackgroundWorkJob,
  isBackgroundWorkJobCancelled: h.isBackgroundWorkJobCancelled,
  touchBackgroundWorkJobLock: async () => true,
}));

vi.mock("@/core/catalog/providerItemAudit", () => ({
  runProviderItemAudit: h.runProviderItemAudit,
}));

vi.mock("@/providers/shared/wayback/archiveRun", () => ({
  runArchiveJob: h.runArchiveJob,
}));

vi.mock("@/core/enrich/titles/tokenCorpusRebuild", () => ({
  rebuildTokenCorpusIndex: h.rebuildTokenCorpusIndex,
}));

vi.mock("@/lib/admin/catalogueExtractRunner", () => ({
  catalogueExtractTimeoutMs: () => 60_000,
  isCatalogueExtractTarget: (value: unknown) =>
    value === "pokemon" ||
    value === "lorcana" ||
    value === "lorcana-web" ||
    value === "lorcana-mobile" ||
    value === "lorcana-cards" ||
    value === "naruto" ||
    value === "dbs-cg" ||
    value === "dbs-fw",
  normalizeCatalogueExtractTarget: (value: unknown) => {
    if (value === "pokemon") return "pokemon";
    if (
      value === "lorcana" ||
      value === "lorcana-web" ||
      value === "lorcana-mobile" ||
      value === "lorcana-cards"
    ) {
      return "lorcana";
    }
    if (value === "naruto") return "naruto";
    if (value === "dbs-cg" || value === "dragonball/cg") return "dbs-cg";
    if (value === "dbs-fw" || value === "dragonball/fw") return "dbs-fw";
    return null;
  },
  runCatalogueExtractCommand: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/core/collect/jobs/metadataRefreshSession", () => ({
  adoptItemMetadataRefreshOnWorker: h.adoptItemMetadataRefreshOnWorker,
  finishItemMetadataRefresh: h.finishItemMetadataRefresh,
  isAbortError: (error: unknown) =>
    error instanceof Error && error.name === "AbortError",
}));

vi.mock("@/core/enrich", () => ({
  fetchAndStoreMetadata: h.fetchAndStoreMetadata,
}));

vi.mock("@/core/enrich/platform", () => ({
  resolveGameMetadataPlatform: vi.fn(() => null),
}));

vi.mock("@/core/enrich/persistProviderExternalLinks", () => ({
  repairProviderExternalLinksForItem: h.repairProviderExternalLinksForItem,
}));

vi.mock("@/core/commerce/pricing/itemDisplay", () => ({
  itemPricesContextFromRecord: h.itemPricesContextFromRecord,
  itemPricesRefreshForceReason: h.itemPricesRefreshForceReason,
  refreshItemPricesFromContext: h.refreshItemPricesFromContext,
}));

vi.mock("@/core/enrich/media/imageMetrics", () => ({
  isCoverResolutionAcceptable: vi.fn(() => true),
  readFileImageMetrics: vi.fn(),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    item: {
      findUnique: h.prismaItemFindUnique,
      update: h.prismaItemUpdate,
    },
  },
}));

vi.mock("@/core/collect/seriesSiblingBarcodes", () => ({
  attachSeriesSiblingBarcodesFromProviders: vi.fn().mockResolvedValue({
    attached: [],
  }),
}));

import {
  executeBackgroundWorkJob,
  executeMetadataRefreshJob,
  executePriceRefreshJob,
} from "./workRunner";
import type { BackgroundWorkJobRow } from "./workQueue";

describe("executeMetadataRefreshJob", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.isBackgroundWorkJobCancelled.mockResolvedValue(false);
    h.adoptItemMetadataRefreshOnWorker.mockResolvedValue({
      generation: 1,
      signal: new AbortController().signal,
      controller: new AbortController(),
    });
    h.fetchAndStoreMetadata.mockResolvedValue({ title: "Wakfu" });
    h.prismaItemFindUnique.mockResolvedValue({
      id: "item-1",
      userId: "user-1",
      name: "Wakfu",
      barcode: null,
      metadataId: "meta-1",
      imageUrl: null,
      shelf: { type: "books", name: "Mangas" },
      metadata: { title: "Wakfu", aliases: null, facts: [] },
    });
    h.itemPricesContextFromRecord.mockReturnValue({
      id: "item-1",
      barcode: null,
      name: "Wakfu",
      metadataId: "meta-1",
      metadataTitle: "Wakfu",
      metadataAliases: null,
      metadataFacts: [],
      shelfType: "books",
      shelfName: "Mangas",
    });
    h.itemPricesRefreshForceReason.mockResolvedValue("stale");
  });

  it("finishes the metadata stamp then enqueues priceRefresh instead of awaiting prices", async () => {
    const order: string[] = [];
    h.finishItemMetadataRefresh.mockImplementation(async () => {
      order.push("finish");
    });
    h.enqueueBackgroundWorkJob.mockImplementation(async () => {
      order.push("enqueue-prices");
      return { id: "price-1" };
    });
    h.repairProviderExternalLinksForItem.mockImplementation(async () => {
      order.push("repair-links");
    });

    await executeMetadataRefreshJob(
      {
        id: "job-1",
        kind: "metadataRefresh",
        status: "running",
        itemId: "item-1",
        userId: "user-1",
        payload: {},
        attempts: 1,
        lockedAt: new Date(),
        lockedBy: "worker",
        runAfter: new Date(),
        error: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        finishedAt: null,
      } as BackgroundWorkJobRow,
      {
        itemId: "item-1",
        lookupQuery: "Wakfu Tome 3",
        shelfType: "books",
        shelfName: "Mangas",
        generation: 1,
        forceRefresh: true,
        bypassMetadataCache: true,
        discoverAllEligibleProviders: true,
      },
    );

    expect(h.fetchAndStoreMetadata).toHaveBeenCalled();
    expect(h.fetchAndStoreMetadata.mock.calls[0]?.[10]).toEqual({
      discoverAllEligibleProviders: true,
    });
    expect(h.refreshItemPricesFromContext).not.toHaveBeenCalled();
    expect(h.enqueueBackgroundWorkJob).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "priceRefresh",
        itemId: "item-1",
        replaceOpenForItem: true,
      }),
    );
    expect(order.indexOf("finish")).toBeLessThan(
      order.indexOf("enqueue-prices"),
    );
  });

  it("skips post-metadata price enqueue when the cache is still fresh", async () => {
    h.itemPricesRefreshForceReason.mockResolvedValueOnce(null);

    await executeMetadataRefreshJob(
      {
        id: "job-2",
        kind: "metadataRefresh",
        status: "running",
        itemId: "item-1",
        userId: "user-1",
        payload: {},
        attempts: 1,
        lockedAt: new Date(),
        lockedBy: "worker",
        runAfter: new Date(),
        error: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        finishedAt: null,
      } as BackgroundWorkJobRow,
      {
        itemId: "item-1",
        lookupQuery: "Wakfu Tome 3",
        shelfType: "books",
        shelfName: "Mangas",
        generation: 1,
        forceRefresh: true,
        bypassMetadataCache: true,
      },
    );

    expect(h.enqueueBackgroundWorkJob).not.toHaveBeenCalled();
    expect(h.repairProviderExternalLinksForItem).toHaveBeenCalled();
  });

  it("enqueues a soft priceRefresh (force:false) when prices need refresh", async () => {
    h.itemPricesRefreshForceReason.mockResolvedValueOnce("stale");

    await executeMetadataRefreshJob(
      {
        id: "job-3",
        kind: "metadataRefresh",
        status: "running",
        itemId: "item-1",
        userId: "user-1",
        payload: {},
        attempts: 1,
        lockedAt: new Date(),
        lockedBy: "worker",
        runAfter: new Date(),
        error: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        finishedAt: null,
      } as BackgroundWorkJobRow,
      {
        itemId: "item-1",
        lookupQuery: "Wakfu Tome 3",
        shelfType: "books",
        shelfName: "Mangas",
        generation: 1,
        forceRefresh: true,
        bypassMetadataCache: true,
      },
    );

    expect(h.enqueueBackgroundWorkJob).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "priceRefresh",
        payload: expect.objectContaining({ force: false }),
      }),
    );
  });

  it("force-enqueues priceRefresh when cached reference fiche mismatches the pin", async () => {
    h.itemPricesRefreshForceReason.mockResolvedValueOnce(
      "approved-fiche-mismatch",
    );

    await executeMetadataRefreshJob(
      {
        id: "job-4",
        kind: "metadataRefresh",
        status: "running",
        itemId: "item-1",
        userId: "user-1",
        payload: {},
        attempts: 1,
        lockedAt: new Date(),
        lockedBy: "worker",
        runAfter: new Date(),
        error: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        finishedAt: null,
      } as BackgroundWorkJobRow,
      {
        itemId: "item-1",
        lookupQuery: "PlayStation 2 Slim Rose",
        shelfType: "hardware",
        shelfName: "Consoles",
        generation: 1,
        forceRefresh: true,
        bypassMetadataCache: true,
      },
    );

    expect(h.enqueueBackgroundWorkJob).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "priceRefresh",
        payload: expect.objectContaining({ force: true }),
      }),
    );
  });
});

describe("executePriceRefreshJob", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.prismaItemFindUnique.mockResolvedValue(null);
    h.itemPricesContextFromRecord.mockReset();
  });

  it("aborts in-flight price scrapes when the job timeout fires", async () => {
    vi.useFakeTimers();
    let sawAbort = false;
    h.refreshItemPricesFromContext.mockImplementation(
      async (_context, options) =>
        new Promise((_resolve, reject) => {
          options?.signal?.addEventListener("abort", () => {
            sawAbort = true;
            const error = new Error("Aborted");
            error.name = "AbortError";
            reject(error);
          });
        }),
    );

    const done = executePriceRefreshJob({
      id: "item-price-1",
      barcode: "0045496365226",
      name: "Super Monkey Ball",
      shelfType: "games",
      shelfName: "Wii",
      force: true,
    });

    await vi.advanceTimersByTimeAsync(60_000);
    await expect(done).resolves.toBeUndefined();
    expect(sawAbort).toBe(true);
    expect(h.refreshItemPricesFromContext).toHaveBeenCalledWith(
      expect.objectContaining({ id: "item-price-1" }),
      expect.objectContaining({
        force: true,
        signal: expect.any(AbortSignal),
      }),
    );
    vi.useRealTimers();
  });

  it("hydrates printKey from the live item when the job payload omitted it", async () => {
    h.prismaItemFindUnique.mockResolvedValue({
      id: "item-tcg-1",
      name: "Hiro Hamada - Concepteur d'armures",
      printKey: "lorcana:7-24b-p2",
      barcode: null,
      shelf: { type: "tcg", name: "Lorcana" },
      metadata: null,
    });
    h.itemPricesContextFromRecord.mockReturnValue({
      id: "item-tcg-1",
      name: "Hiro Hamada - Concepteur d'armures",
      printKey: "lorcana:7-24b-p2",
      shelfType: "tcg",
      shelfName: "Lorcana",
    });
    h.refreshItemPricesFromContext.mockResolvedValue({
      priceNew: null,
      priceUsed: null,
      priceUsedCIB: null,
      priceLastUpdated: null,
      priceSources: [],
      priceObservations: [],
    });

    await executePriceRefreshJob({
      id: "item-tcg-1",
      name: "Hiro Hamada - Concepteur d'armures",
      shelfType: "tcg",
      shelfName: "Lorcana",
      // Intentionally no printKey — older enqueue payloads omitted it.
    });

    expect(h.itemPricesContextFromRecord).toHaveBeenCalled();
    expect(h.refreshItemPricesFromContext).toHaveBeenCalledWith(
      expect.objectContaining({ printKey: "lorcana:7-24b-p2" }),
      expect.any(Object),
    );
  });
});

describe("executeBackgroundWorkJob", () => {
  it("lance l'audit des sources sur des objets réels", async () => {
    h.runProviderItemAudit.mockResolvedValue({
      items: 2,
      rows: [],
      summary: [],
      startedAt: "2026-12-19T00:00:00.000Z",
      finishedAt: "2026-12-19T00:10:00.000Z",
    });

    await executeBackgroundWorkJob({
      id: "job-audit",
      kind: "providerItemAudit",
      payload: {},
    } as unknown as BackgroundWorkJobRow);

    expect(h.runProviderItemAudit).toHaveBeenCalledTimes(1);
  });

  describe("archivage des sources", () => {
    const job = {
      id: "job-archive",
      kind: "webArchive",
      payload: {},
      userId: "admin-1",
    } as unknown as BackgroundWorkJobRow;
    const slice = { sent: 2, archived: 2, refused: 0 };

    it("remet la tranche suivante en file, à l'heure dite", async () => {
      h.enqueueBackgroundWorkJob.mockClear();
      h.isBackgroundWorkJobCancelled.mockResolvedValue(false);
      h.runArchiveJob.mockResolvedValue({ ...slice, resumeInMs: 900_000 });
      const before = Date.now();
      await executeBackgroundWorkJob(job);
      expect(h.runArchiveJob.mock.calls[0]![0]).toEqual([
        { first: ["annonces.example"] },
      ]);
      expect(h.enqueueBackgroundWorkJob).toHaveBeenCalledTimes(1);
      const [next] = h.enqueueBackgroundWorkJob.mock.calls[0]!;
      expect(next).toMatchObject({ kind: "webArchive", userId: "admin-1" });
      expect(next.runAfter.getTime()).toBeGreaterThanOrEqual(before + 900_000);
    });

    it("s'arrête quand tout est fait ou quand le job est annulé", async () => {
      h.enqueueBackgroundWorkJob.mockClear();
      h.isBackgroundWorkJobCancelled.mockResolvedValue(false);
      h.runArchiveJob.mockResolvedValue({ ...slice, resumeInMs: null });
      await executeBackgroundWorkJob(job);
      h.isBackgroundWorkJobCancelled.mockResolvedValue(true);
      h.runArchiveJob.mockResolvedValue({ ...slice, resumeInMs: 0 });
      await executeBackgroundWorkJob(job);
      expect(h.enqueueBackgroundWorkJob).not.toHaveBeenCalled();
      h.isBackgroundWorkJobCancelled.mockResolvedValue(false);
    });
  });

  it("reconstruit l'index IDF des titres", async () => {
    h.rebuildTokenCorpusIndex.mockResolvedValue({
      docCount: 3,
      tokenCount: 7,
      filePath: "/tmp/token-df.json",
      top: [{ token: "tome", df: 3 }],
    });

    await executeBackgroundWorkJob({
      id: "job-idf",
      kind: "titleIdfRebuild",
      payload: {},
    } as unknown as BackgroundWorkJobRow);

    expect(h.rebuildTokenCorpusIndex).toHaveBeenCalledTimes(1);
  });

  // Les sortes historiques déclarées : `legacyCatalogKinds.test.ts`.
  it("une sorte qu'aucun module ne déclare reste une erreur", async () => {
    h.catalogModuleForLegacyWorkKind.mockReturnValue(undefined);

    await expect(
      executeBackgroundWorkJob({
        id: "job-1",
        kind: "sorteInconnue",
        payload: {},
      } as unknown as BackgroundWorkJobRow),
    ).rejects.toThrow(/Unknown background work kind/);
  });
});
