import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const h = vi.hoisted(() => ({
  access: vi.fn(),
  summarizeShelfItemPrices: vi.fn(),
  reconcileOrphanedMetadataRefreshesForUser: vi.fn(),
  shelf: {
    findUnique: vi.fn(),
    findMany: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  item: { findMany: vi.fn(), count: vi.fn(), aggregate: vi.fn() },
  metadata: { aggregate: vi.fn() },
  barcodeCache: { findMany: vi.fn() },
}));

vi.mock("@/core/collect/jobs/metadataRefreshSession", () => ({
  reconcileOrphanedMetadataRefreshesForUser:
    h.reconcileOrphanedMetadataRefreshesForUser,
}));
vi.mock("@/core/commerce/pricing/resolver", () => ({
  summarizeShelfItemPrices: h.summarizeShelfItemPrices,
}));

vi.mock("@/lib/auth", () => ({
  readSession: h.access,
  requireOwner: h.access,
  collectionUserIdFor: async (user: { id: string; role: string }) =>
    user.role === "guest" ? "owner-1" : user.id,
  getCollectionOwnerId: async () => "owner-1",
  canReadOwnedRow: (
    auth: { id: string; role: string },
    rowUserId: string,
    collectionOwnerId: string | null,
  ) => {
    if (auth.role === "admin") return true;
    if (auth.id === rowUserId) return true;
    return (
      auth.role === "guest" &&
      collectionOwnerId != null &&
      rowUserId === collectionOwnerId
    );
  },
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    shelf: h.shelf,
    item: h.item,
    metadata: h.metadata,
    barcodeCache: h.barcodeCache,
  },
}));
vi.mock("@/core/collect/present", () => ({
  itemListMetadataInclude: { select: { id: true } },
  presentItemFromStorage: (i: { id: string; name?: string }) => ({
    id: i.id,
    name: i.name,
  }),
}));
vi.mock("@/lib/routing/resolveIds", () => ({
  resolveShelfId: async (id: string) => id,
}));
vi.mock("@/lib/routing/shelfSlug", () => ({
  allocateUniqueShelfSlug: async (userId: string, name: string) =>
    `slug-${userId}-${name}`,
  reconcileDuplicateShelfSlugs: async () => 0,
}));
vi.mock("@/core/collect/searchFolded", () => ({
  buildItemSearchConditionsFolded: async () => [],
}));

import { GET, POST, PATCH, DELETE } from "./route";
import { resetShelfBestItemsCache } from "@/lib/collect/shelfBestItems";

const USER = { user: { id: "u1", role: "user" } };
const ADMIN = { user: { id: "admin", role: "admin" } };
const GUEST = { user: { id: "g1", role: "guest" } };

function get(url: string) {
  return new NextRequest(`http://localhost${url}`);
}
function withBody(method: string, body: unknown) {
  return new NextRequest("http://localhost/api/shelves", {
    method,
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  for (const fn of [
    h.access,
    h.summarizeShelfItemPrices,
    h.reconcileOrphanedMetadataRefreshesForUser,
    h.shelf.findUnique,
    h.shelf.findMany,
    h.shelf.create,
    h.shelf.update,
    h.shelf.delete,
    h.item.findMany,
    h.item.count,
    h.barcodeCache.findMany,
  ]) {
    fn.mockReset();
  }
  h.barcodeCache.findMany.mockResolvedValue([]);
  h.item.findMany.mockResolvedValue([]);
  h.item.count.mockResolvedValue(0);
  // Signature du choix du meilleur objet (cache, lib/collect/shelfBestItems).
  h.item.aggregate.mockResolvedValue({ _count: { _all: 0 }, _max: {} });
  h.metadata.aggregate.mockResolvedValue({ _max: {} });
  resetShelfBestItemsCache();
  h.summarizeShelfItemPrices.mockResolvedValue(new Map());
  h.reconcileOrphanedMetadataRefreshesForUser.mockResolvedValue(0);
});

describe("GET /api/shelves — autorisation & cloisonnement", () => {
  it("la lecture ne renvoie pas 401 : sans session, on lit en invité", async () => {
    // `readSession` ne refuse jamais ; sans session il rend un invité anonyme.
    h.access.mockResolvedValue({ user: { id: "", role: "guest" } });
    h.shelf.findMany.mockResolvedValue([]);

    const res = await GET(get("/api/shelves"));

    expect(res.status).toBe(200);
  });

  it("403 sur l'étagère d'un autre user (non admin)", async () => {
    h.access.mockResolvedValue(USER);
    h.shelf.findUnique.mockResolvedValue({ userId: "u2", items: [] });

    const res = await GET(get("/api/shelves?id=s1"));

    expect(res.status).toBe(403);
    expect(h.reconcileOrphanedMetadataRefreshesForUser).toHaveBeenCalledWith(
      "u1",
    );
  });

  it("autorise le propriétaire", async () => {
    h.access.mockResolvedValue(USER);
    h.shelf.findUnique.mockResolvedValue({ userId: "u1", items: [] });

    const res = await GET(get("/api/shelves?id=s1"));

    expect(res.status).toBe(200);
  });

  it("avec q, ne lit que les objets de l'étagère qui répondent ; sans q, tous", async () => {
    h.access.mockResolvedValue(USER);
    h.shelf.findUnique.mockResolvedValue({ id: "s1", userId: "u1", items: [] });

    expect((await GET(get("/api/shelves?id=s1&q=mario"))).status).toBe(200);
    expect(h.shelf.findUnique.mock.calls[0][0].include.items.where).toEqual({
      OR: [],
    });

    h.shelf.findUnique.mockClear();
    expect((await GET(get("/api/shelves?id=s1"))).status).toBe(200);
    expect(
      h.shelf.findUnique.mock.calls[0][0].include.items.where,
    ).toBeUndefined();
  });

  it("la liste est cloisonnée à l'utilisateur courant", async () => {
    h.access.mockResolvedValue(USER);
    h.shelf.findMany.mockResolvedValue([]);

    await GET(get("/api/shelves"));

    expect(h.shelf.findMany.mock.calls[0][0].where.userId).toBe("u1");
  });

  it("le guest lit la collection du propriétaire", async () => {
    h.access.mockResolvedValue(GUEST);
    h.shelf.findMany.mockResolvedValue([]);

    await GET(get("/api/shelves"));

    expect(h.shelf.findMany.mock.calls[0][0].where.userId).toBe("owner-1");
    expect(h.reconcileOrphanedMetadataRefreshesForUser).not.toHaveBeenCalled();
  });

  it("un visiteur anonyme (session guest vide) lit aussi la collection owner", async () => {
    h.access.mockResolvedValue({
      user: { id: "", role: "guest" },
    });
    h.shelf.findMany.mockResolvedValue([]);

    await GET(get("/api/shelves"));

    expect(h.shelf.findMany.mock.calls[0][0].where.userId).toBe("owner-1");
  });

  it("attache le bestItem = l'item le mieux noté ayant un fond", async () => {
    h.access.mockResolvedValue(USER);
    h.shelf.findMany.mockResolvedValue([
      { id: "s1", name: "S", _count: { items: 2 } },
    ]);
    h.item.findMany.mockResolvedValue([
      {
        shelfId: "s1",
        imageUrl: "low.jpg",
        backgroundImageUrl: "low-bg.jpg",
        metadata: {
          imageUrl: null,
          heroImageUrl: null,
          facts: JSON.stringify([{ kind: "rating", value: "6/10" }]),
        },
      },
      {
        shelfId: "s1",
        imageUrl: "top.jpg",
        backgroundImageUrl: null,
        metadata: {
          imageUrl: null,
          heroImageUrl: "top-hero.jpg",
          facts: JSON.stringify([{ kind: "rating", value: "9/10" }]),
        },
      },
    ]);

    const res = await GET(get("/api/shelves"));
    const body = await res.json();

    expect(body[0].bestItem).toEqual({
      imageUrl: "top.jpg",
      backgroundImageUrl: "top-hero.jpg",
    });
  });

  it("lite=1 saute l'enrichissement bestItem", async () => {
    h.access.mockResolvedValue(USER);
    h.shelf.findMany.mockResolvedValue([
      { id: "s1", name: "S", _count: { items: 2 } },
    ]);

    const res = await GET(get("/api/shelves?lite=1"));
    const body = await res.json();

    expect(body[0]).toMatchObject({ id: "s1", name: "S" });
    expect(body[0].bestItem).toBeUndefined();
    expect(h.item.findMany).not.toHaveBeenCalled();
  });

  it("aligne les numéros de volume d'une série, sans toucher aux items isolés", async () => {
    h.access.mockResolvedValue(USER);
    h.shelf.findUnique.mockResolvedValue({
      userId: "u1",
      type: "books",
      name: "Manga",
      items: [
        { id: "v1", name: "Naruto Tome 1" },
        { id: "v2", name: "Naruto Tome 2" },
        { id: "v12", name: "Naruto Tome 12" },
        { id: "solo", name: "Mighty No. 9" },
      ],
    });

    const res = await GET(get("/api/shelves?id=s1"));
    const body = await res.json();
    const nameById = Object.fromEntries(
      body.items.map((item: { id: string; name: string }) => [
        item.id,
        item.name,
      ]),
    );

    expect(nameById.v1).toBe("Naruto Tome 01");
    expect(nameById.v2).toBe("Naruto Tome 02");
    expect(nameById.v12).toBe("Naruto Tome 12");
    // Lone numbered title is never coerced into a series.
    expect(nameById.solo).toBe("Mighty No. 9");
  });
});

describe("POST /api/shelves — autorisation", () => {
  it("403 pour un invité", async () => {
    h.access.mockResolvedValue(GUEST);

    const res = await POST(withBody("POST", { name: "S", type: "games" }));

    expect(res.status).toBe(403);
    expect(h.shelf.create).not.toHaveBeenCalled();
  });

  it("crée l'étagère avec le userId du propriétaire", async () => {
    h.access.mockResolvedValue(USER);
    h.shelf.create.mockResolvedValue({ id: "s1", items: [] });

    const res = await POST(
      withBody("POST", {
        name: "S",
        type: "games",
        cardFormat: "portrait",
      }),
    );

    expect(res.status).toBe(200);
    expect(h.shelf.create.mock.calls[0][0].data.userId).toBe("u1");
    expect(h.shelf.create.mock.calls[0][0].data.cardFormat).toBe("portrait");
    expect(h.shelf.create.mock.calls[0][0].data.slug).toBe("slug-u1-S");
  });
});

describe("corps de /api/shelves", () => {
  beforeEach(() => {
    h.access.mockResolvedValue(USER);
    h.shelf.findUnique.mockResolvedValue({ userId: "u1" });
  });

  it("accepte ce que la fenêtre d'étagère envoie", async () => {
    h.shelf.create.mockResolvedValue({ id: "s1", items: [] });
    h.shelf.update.mockResolvedValue({ id: "s1", items: [] });
    const form = {
      name: "S",
      imageUrl: null,
      color: "#3b82f6",
      type: "games",
      cardFormat: "default",
    };

    expect((await POST(withBody("POST", form))).status).toBe(200);
    const res = await PATCH(withBody("PATCH", { ...form, id: "s1" }));

    expect(res.status).toBe(200);
    expect(h.shelf.update.mock.calls[0][0].data).toEqual({
      ...form,
      slug: "slug-u1-S",
    });
  });

  it("ne touche que les champs envoyés", async () => {
    h.shelf.update.mockResolvedValue({ id: "s1", items: [] });

    await PATCH(withBody("PATCH", { id: "s1", color: null }));

    expect(h.shelf.update.mock.calls[0][0].data).toEqual({ color: null });
  });

  it("refuse en 400 un corps invalide", async () => {
    for (const body of [
      { type: "games" },
      { name: 3, type: "games" },
      { name: "S", type: "inconnu" },
      { name: "S", type: "games", color: 3 },
    ]) {
      const res = await POST(withBody("POST", body));
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
    for (const body of [
      { name: "S" },
      { id: "s1", name: 3 },
      { id: "s1", type: "inconnu" },
    ]) {
      const res = await PATCH(withBody("PATCH", body));
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
    expect(h.shelf.create).not.toHaveBeenCalled();
    expect(h.shelf.update).not.toHaveBeenCalled();
  });
});

describe("PATCH /api/shelves — autorisation", () => {
  it("403 pour un invité", async () => {
    h.access.mockResolvedValue(GUEST);

    const res = await PATCH(withBody("PATCH", { id: "s1", name: "Y" }));

    expect(res.status).toBe(403);
    expect(h.shelf.update).not.toHaveBeenCalled();
  });

  it("403 sur l'étagère d'un autre user", async () => {
    h.access.mockResolvedValue(USER);
    h.shelf.findUnique.mockResolvedValue({ userId: "u2" });

    const res = await PATCH(withBody("PATCH", { id: "s1", name: "Y" }));

    expect(res.status).toBe(403);
    expect(h.shelf.update).not.toHaveBeenCalled();
  });

  it("un admin peut modifier l'étagère d'un autre user", async () => {
    h.access.mockResolvedValue(ADMIN);
    h.shelf.findUnique.mockResolvedValue({ userId: "u2" });
    h.shelf.update.mockResolvedValue({ id: "s1", items: [] });

    const res = await PATCH(withBody("PATCH", { id: "s1", name: "Y" }));

    expect(res.status).toBe(200);
    // Slug unique parmi les étagères du propriétaire, pas de l'admin.
    expect(h.shelf.update.mock.calls[0][0].data.slug).toBe("slug-u2-Y");
  });
});

describe("DELETE /api/shelves — autorisation", () => {
  it("403 pour un invité", async () => {
    h.access.mockResolvedValue(GUEST);

    const res = await DELETE(get("/api/shelves?id=s1"));

    expect(res.status).toBe(403);
    expect(h.shelf.delete).not.toHaveBeenCalled();
  });

  it("400 quand id manque", async () => {
    h.access.mockResolvedValue(USER);

    const res = await DELETE(get("/api/shelves"));

    expect(res.status).toBe(400);
  });

  it("403 sur l'étagère d'un autre user", async () => {
    h.access.mockResolvedValue(USER);
    h.shelf.findUnique.mockResolvedValue({ userId: "u2" });

    const res = await DELETE(get("/api/shelves?id=s1"));

    expect(res.status).toBe(403);
    expect(h.shelf.delete).not.toHaveBeenCalled();
  });

  it("supprime l'étagère de son propriétaire", async () => {
    h.access.mockResolvedValue(USER);
    h.shelf.findUnique.mockResolvedValue({ userId: "u1" });
    h.item.count.mockResolvedValue(0);
    h.shelf.delete.mockResolvedValue({});

    const res = await DELETE(get("/api/shelves?id=s1"));

    expect(res.status).toBe(200);
    expect(h.shelf.delete).toHaveBeenCalled();
  });

  it("refuse de supprimer une étagère non vide", async () => {
    h.access.mockResolvedValue(USER);
    h.shelf.findUnique.mockResolvedValue({ userId: "u1" });
    h.item.count.mockResolvedValue(3);

    const res = await DELETE(get("/api/shelves?id=s1"));

    expect(res.status).toBe(409);
    await expect(res.json()).resolves.toMatchObject({
      code: "SHELF_NOT_EMPTY",
      itemCount: 3,
    });
    expect(h.shelf.delete).not.toHaveBeenCalled();
  });
});
