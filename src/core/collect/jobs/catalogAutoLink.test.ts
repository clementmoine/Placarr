import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  itemFindMany: vi.fn(),
  itemFindUnique: vi.fn(),
  itemUpdate: vi.fn((args: unknown) => ({ op: "item.update", args })),
  linkFindUnique: vi.fn(),
  linkCreateMany: vi.fn(),
  linkUpdate: vi.fn((args: unknown) => ({ op: "link.update", args })),
  linkUpdateMany: vi.fn(),
  linkUpsert: vi.fn((args: unknown) => ({ op: "link.upsert", args })),
  transaction: vi.fn(async (ops: unknown[]) => ops),
  sealed: vi.fn(),
  search: vi.fn(),
  refresh: vi.fn(),
  searchPrints: vi.fn() as unknown,
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    item: {
      findMany: h.itemFindMany,
      findUnique: h.itemFindUnique,
      update: h.itemUpdate,
    },
    itemCatalogLink: {
      findUnique: h.linkFindUnique,
      createMany: h.linkCreateMany,
      update: h.linkUpdate,
      updateMany: h.linkUpdateMany,
      upsert: h.linkUpsert,
    },
    $transaction: h.transaction,
  },
}));

vi.mock("@/core/catalog/catalog", () => ({
  getCatalogProviderModule: (id: string) =>
    id === "cards"
      ? {
          info: { id: "cards", types: ["tcg"] },
          catalog: { dataPack: "packa" },
          searchPrints: h.searchPrints,
        }
      : undefined,
}));

vi.mock("@/core/identify/resolveSealedSkuByBarcode", () => ({
  resolveSealedSkuByBarcode: h.sealed,
}));

vi.mock("@/core/identify/printSearch", () => ({
  searchPrintCandidates: h.search,
}));

vi.mock("@/lib/collect/sealedProductsLoad", () => ({
  loadSealedProductEntries: () => [
    { slug: "display-1", name: "Display S1", image: "/assets/d1.webp" },
  ],
}));

vi.mock("@/core/collect/jobs/printCatalogPropagate", () => ({
  enqueueSoftCatalogRefresh: h.refresh,
}));

import {
  CatalogLinkActionError,
  decideItemCatalogLink,
  runCatalogAutoLink,
} from "./catalogAutoLink";

const shelf = { type: "tcg", name: "Mes cartes" };
const identity = {
  kind: "object",
  printKey: null,
  skuKey: null,
  skuName: null,
  setCode: null,
};

function manualItem(extra: Record<string, unknown> = {}) {
  return {
    id: "i1",
    name: "Display",
    barcode: null,
    language: null,
    ...identity,
    shelf,
    catalogLinks: [],
    ...extra,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  h.sealed.mockReturnValue(null);
  h.search.mockResolvedValue([]);
  h.refresh.mockResolvedValue(true);
});

describe("runCatalogAutoLink", () => {
  it("does nothing for a provider without catalogue", async () => {
    expect(await runCatalogAutoLink({ providerId: "nope" })).toEqual({
      linked: 0,
      proposed: 0,
    });
    expect(h.itemFindMany).not.toHaveBeenCalled();
  });

  it("only reads unlinked items on the synced pack's shelves", async () => {
    h.itemFindMany.mockResolvedValue([]);
    await runCatalogAutoLink({ providerId: "cards" });
    const where = h.itemFindMany.mock.calls[0]?.[0]?.where;
    expect(where).toMatchObject({
      printKey: null,
      skuKey: null,
      shelf: {
        OR: [{ dataPack: "packa" }, { dataPack: null, type: { in: ["tcg"] } }],
      },
    });
  });

  it("links a unique barcode, keeps the previous identity, refreshes softly", async () => {
    h.itemFindMany.mockResolvedValue([
      manualItem({ barcode: "3700000000001" }),
    ]);
    h.sealed.mockReturnValue({
      confidence: "sure",
      productKey: "packa::display-1",
      packId: "packa",
    });

    const result = await runCatalogAutoLink({ providerId: "cards" });

    expect(result).toEqual({ linked: 1, proposed: 0 });
    expect(h.itemUpdate).toHaveBeenCalledWith({
      where: { id: "i1" },
      data: {
        kind: "sealed",
        skuKey: "packa::display-1",
        skuName: "Display S1",
      },
    });
    const upsert = h.linkUpsert.mock.calls[0]?.[0] as {
      create: Record<string, unknown>;
    };
    expect(upsert.create).toMatchObject({
      itemId: "i1",
      status: "linked",
      method: "barcode",
      targetKind: "sealed",
      targetKey: "packa::display-1",
      previous: JSON.stringify(identity),
    });
    expect(h.refresh).toHaveBeenCalledWith(
      { itemId: "i1", lookupQuery: "Display", barcode: "3700000000001" },
      shelf,
    );
  });

  it("only proposes on a title, never touches the item", async () => {
    h.itemFindMany.mockResolvedValue([manualItem({ name: "Pikachu" })]);
    h.search.mockResolvedValue([
      { printKey: "game:1", title: "Pikachu", reference: "1/10" },
      { printKey: "game:2", title: "Pikachu V", reference: "2/10" },
    ]);

    const result = await runCatalogAutoLink({ providerId: "cards" });

    expect(result).toEqual({ linked: 0, proposed: 1 });
    expect(h.itemUpdate).not.toHaveBeenCalled();
    expect(h.linkCreateMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          itemId: "i1",
          status: "proposed",
          method: "title",
          targetKey: "game:1",
        }),
      ],
      skipDuplicates: true,
    });
  });

  it("does not re-create a proposal already shown or refused", async () => {
    h.itemFindMany.mockResolvedValue([
      manualItem({
        name: "Pikachu",
        catalogLinks: [{ targetKey: "game:1", status: "proposed" }],
      }),
    ]);
    h.search.mockResolvedValue([
      { printKey: "game:1", title: "Pikachu", reference: "1/10" },
    ]);
    expect(await runCatalogAutoLink({ providerId: "cards" })).toEqual({
      linked: 0,
      proposed: 0,
    });
    expect(h.linkCreateMany).not.toHaveBeenCalled();
  });

  it("never re-links a barcode the user undid", async () => {
    h.itemFindMany.mockResolvedValue([
      manualItem({
        barcode: "3700000000001",
        catalogLinks: [{ targetKey: "packa::display-1", status: "reverted" }],
      }),
    ]);
    h.sealed.mockReturnValue({
      confidence: "sure",
      productKey: "packa::display-1",
      packId: "packa",
    });
    expect(await runCatalogAutoLink({ providerId: "cards" })).toEqual({
      linked: 0,
      proposed: 0,
    });
    expect(h.itemUpdate).not.toHaveBeenCalled();
  });
});

describe("decideItemCatalogLink", () => {
  const item = {
    id: "i1",
    name: "Pikachu",
    barcode: null,
    ...identity,
    shelf,
  };

  it("accepts a proposal: links, drops the other proposals, refreshes", async () => {
    h.linkFindUnique.mockResolvedValue({
      id: "l1",
      itemId: "i1",
      status: "proposed",
      method: "title",
      targetKind: "print",
      targetKey: "game:1",
      providerId: "cards",
      packId: null,
      title: "Pikachu",
      reference: "1/10",
      imageUrl: null,
      previous: null,
    });
    h.itemFindUnique.mockResolvedValue(item);

    await decideItemCatalogLink({
      itemId: "i1",
      linkId: "l1",
      action: "accept",
    });

    expect(h.itemUpdate).toHaveBeenCalledWith({
      where: { id: "i1" },
      data: { kind: "card", printKey: "game:1", setCode: null },
    });
    expect(h.linkUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "l1" },
        data: expect.objectContaining({ status: "linked" }),
      }),
    );
    expect(h.linkUpdateMany).toHaveBeenCalledWith({
      where: { itemId: "i1", status: "proposed", id: { not: "l1" } },
      data: expect.objectContaining({ status: "rejected" }),
    });
    expect(h.refresh).toHaveBeenCalled();
  });

  it("undoes a link by restoring the identity it replaced", async () => {
    h.linkFindUnique.mockResolvedValue({
      id: "l1",
      itemId: "i1",
      status: "linked",
      targetKey: "packa::display-1",
      previous: JSON.stringify(identity),
    });
    h.itemFindUnique.mockResolvedValue({
      ...item,
      kind: "sealed",
      skuKey: "packa::display-1",
    });

    await decideItemCatalogLink({
      itemId: "i1",
      linkId: "l1",
      action: "revert",
    });

    expect(h.itemUpdate).toHaveBeenCalledWith({
      where: { id: "i1" },
      data: identity,
    });
    expect(h.linkUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "reverted" }),
      }),
    );
  });

  it("refuses a link that belongs to another item", async () => {
    h.linkFindUnique.mockResolvedValue({ id: "l1", itemId: "other" });
    await expect(
      decideItemCatalogLink({ itemId: "i1", linkId: "l1", action: "reject" }),
    ).rejects.toBeInstanceOf(CatalogLinkActionError);
  });
});
