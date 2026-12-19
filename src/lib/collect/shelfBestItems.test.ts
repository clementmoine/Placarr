import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  findMany: vi.fn(),
  itemAggregate: vi.fn(),
  metadataAggregate: vi.fn(),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    item: { findMany: h.findMany, aggregate: h.itemAggregate },
    metadata: { aggregate: h.metadataAggregate },
  },
}));

import { resetShelfBestItemsCache, withBestItems } from "./shelfBestItems";

const rating = (value: string) => JSON.stringify([{ kind: "rating", value }]);

function signature(count: number, itemAt: string, metaAt = itemAt) {
  h.itemAggregate.mockResolvedValue({
    _count: { _all: count },
    _max: { updatedAt: new Date(itemAt) },
  });
  h.metadataAggregate.mockResolvedValue({
    _max: { updatedAt: new Date(metaAt) },
  });
}

beforeEach(() => {
  resetShelfBestItemsCache();
  h.findMany.mockReset().mockResolvedValue([
    {
      shelfId: "s1",
      imageUrl: "/low.jpg",
      backgroundImageUrl: null,
      metadata: {
        imageUrl: null,
        heroImageUrl: "/low-bg.jpg",
        facts: rating("6/10"),
      },
    },
    {
      shelfId: "s1",
      imageUrl: "/high.jpg",
      backgroundImageUrl: "/high-bg.jpg",
      metadata: { imageUrl: null, heroImageUrl: null, facts: rating("9/10") },
    },
    {
      shelfId: "s2",
      imageUrl: null,
      backgroundImageUrl: null,
      metadata: null,
    },
  ]);
  signature(3, "2026-12-19T10:00:00Z");
});

describe("withBestItems", () => {
  it("choisit l'objet le mieux noté qui a une image, par étagère", async () => {
    const out = await withBestItems([{ id: "s1" }, { id: "s2" }]);
    expect(out).toEqual([
      {
        id: "s1",
        bestItem: { imageUrl: "/high.jpg", backgroundImageUrl: "/high-bg.jpg" },
      },
      { id: "s2", bestItem: null },
    ]);
  });

  it("ne relit pas les faits tant que rien n'a changé", async () => {
    await withBestItems([{ id: "s1" }, { id: "s2" }]);
    await withBestItems([{ id: "s2" }, { id: "s1" }]);
    expect(h.findMany).toHaveBeenCalledTimes(1);
  });

  it("relit après un objet ou une fiche modifiés", async () => {
    await withBestItems([{ id: "s1" }]);
    signature(3, "2026-12-19T10:00:00Z", "2026-12-19T11:00:00Z");
    await withBestItems([{ id: "s1" }]);
    signature(4, "2026-12-19T10:00:00Z", "2026-12-19T11:00:00Z");
    await withBestItems([{ id: "s1" }]);
    expect(h.findMany).toHaveBeenCalledTimes(3);
  });
});
