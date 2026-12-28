import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  jobCount: vi.fn(),
  itemFindMany: vi.fn(),
  start: vi.fn(async () => ({ startedAt: new Date(), generation: 1 })),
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

  it("rafraîchit les fiches d'une révision plus ancienne, sans les réinitialiser", async () => {
    h.jobCount.mockResolvedValue(0);
    h.itemFindMany.mockResolvedValue([
      {
        id: "item-1",
        name: "Hôtel Giant DS",
        barcode: null,
        shelf: { type: "games", name: "Nintendo DS" },
        metadata: { title: "Hotel Giant DS" },
      },
    ]);

    expect(await enqueueStaleEnrichmentRefreshes(5)).toBe(1);

    const query = h.itemFindMany.mock.calls[0][0];
    expect(query.take).toBe(5);
    expect(query.where.metadataRefreshStartedAt).toBeNull();
    expect(query.where.metadata.OR).toEqual([
      { enrichmentRevision: null },
      { enrichmentRevision: { lt: ENRICHMENT_REVISION } },
      // Copie locale coupée en route : le lien direct interdit est repris.
      {
        attachments: {
          some: {
            source: { in: localImageCopyOnlySourceIds() },
            url: { startsWith: "http" },
          },
        },
      },
    ]);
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
});
