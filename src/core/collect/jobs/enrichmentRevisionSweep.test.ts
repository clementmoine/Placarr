import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  jobCount: vi.fn(),
  itemFindMany: vi.fn(),
  start: vi.fn(async (_job: unknown) => ({
    startedAt: new Date(),
    generation: 1,
  })),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    backgroundWorkJob: { count: h.jobCount },
    item: { findMany: h.itemFindMany },
  },
}));

vi.mock("@/core/collect/jobs/scheduleMetadataRefresh", () => ({
  startItemMetadataRefresh: h.start,
}));

import { localImageCopyOnlySourceIds } from "@/core/catalog/sourceTraits";
import { ENRICHMENT_REVISION } from "@/core/enrich/enrichmentRevision";
import { enqueueStaleEnrichmentRefreshes } from "./enrichmentRevisionSweep";

describe("enqueueStaleEnrichmentRefreshes", () => {
  beforeEach(() => {
    h.jobCount.mockReset();
    h.itemFindMany.mockReset();
    h.start.mockClear();
  });

  it("laisse passer les rafraîchissements demandés avant tout balayage", async () => {
    h.jobCount.mockResolvedValue(2);
    expect(await enqueueStaleEnrichmentRefreshes(5)).toBe(0);
    expect(h.itemFindMany).not.toHaveBeenCalled();
    expect(h.start).not.toHaveBeenCalled();
  });

  const item = (id: string, name = id) => ({
    id,
    name,
    barcode: null,
    shelf: { type: "games", name: "Nintendo DS" },
    metadata: { title: name },
  });
  const brokenImages = {
    attachments: {
      some: {
        source: { in: localImageCopyOnlySourceIds() },
        url: { startsWith: "http" },
      },
    },
  };

  it("rafraîchit les fiches d'une révision plus ancienne, sans les réinitialiser", async () => {
    h.jobCount.mockResolvedValue(0);
    h.itemFindMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([item("item-1", "Hôtel Giant DS")]);

    expect(await enqueueStaleEnrichmentRefreshes(5)).toBe(1);

    const query = h.itemFindMany.mock.calls[1][0];
    expect(query.take).toBe(5);
    expect(query.where.metadataRefreshStartedAt).toBeNull();
    expect(query.where.metadata).toEqual({
      OR: [
        { enrichmentRevision: null },
        { enrichmentRevision: { lt: ENRICHMENT_REVISION } },
      ],
    });
    expect(h.start).toHaveBeenCalledWith(
      expect.objectContaining({
        itemId: "item-1",
        shelfType: "games",
        shelfName: "Nintendo DS",
        forceRefresh: true,
        clearRemoteCover: false,
      }),
    );
  });

  it("répare les images coupées en route avant les fiches seulement anciennes", async () => {
    h.jobCount.mockResolvedValue(0);
    h.itemFindMany
      .mockResolvedValueOnce([item("cassée-1"), item("cassée-2")])
      .mockResolvedValueOnce([item("ancienne-1")]);

    expect(await enqueueStaleEnrichmentRefreshes(5)).toBe(3);

    const [broken, stale] = h.itemFindMany.mock.calls.map(([query]) => query);
    expect(broken.where.metadataRefreshStartedAt).toBeNull();
    expect(broken.where.metadata).toEqual(brokenImages);
    // Une place reste aux fiches anciennes, même si une réparation échoue sans fin.
    expect(broken.take).toBe(4);
    expect(stale.take).toBe(3);
    // Une fiche à la fois cassée et ancienne n'est prise qu'une fois.
    expect(stale.where.id).toEqual({ notIn: ["cassée-1", "cassée-2"] });
    expect(
      h.start.mock.calls.map(([job]) => (job as { itemId: string }).itemId),
    ).toEqual(["cassée-1", "cassée-2", "ancienne-1"]);
  });
});
