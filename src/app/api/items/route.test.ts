import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const h = vi.hoisted(() => ({
  access: vi.fn(),
  item: {
    findUnique: vi.fn(),
    findMany: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  itemPresenceEvent: {
    create: vi.fn(),
  },
  shelf: { findUnique: vi.fn() },
  metadata: { update: vi.fn() },
  resolveShelfId: vi.fn(),
  resolveItemId: vi.fn(),
  fetchAndStoreMetadata: vi.fn(),
  downloadRemoteImage: vi.fn(),
  storeMetadata: vi.fn(),
  syncCroppedCoverAttachment: vi.fn(),
  startItemMetadataRefresh: vi.fn(),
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
    item: h.item,
    itemPresenceEvent: h.itemPresenceEvent,
    shelf: h.shelf,
    metadata: h.metadata,
    backgroundWorkJob: {
      findFirst: vi.fn().mockResolvedValue(null),
      updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      create: vi.fn(),
    },
  },
}));
vi.mock("@/core/enrich", () => ({
  fetchAndStoreMetadata: h.fetchAndStoreMetadata,
  downloadRemoteImage: h.downloadRemoteImage,
}));
vi.mock("@/core/enrich/storage", () => ({
  downloadRemoteImage: h.downloadRemoteImage,
  syncCroppedCoverAttachment: h.syncCroppedCoverAttachment,
  storeMetadata: h.storeMetadata,
}));
vi.mock("@/core/collect/present", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/core/collect/present")>();
  return {
    ...actual,
    presentItem: (i: { id: string }) => ({ presented: "full", id: i.id }),
    presentItemFromStorage: (i: { id: string; name?: string }) => ({
      presented: "storage",
      id: i.id,
      name: i.name ?? "",
    }),
  };
});
vi.mock("@/lib/routing/resolveIds", () => ({
  resolveShelfId: h.resolveShelfId,
  resolveItemId: h.resolveItemId,
}));
vi.mock("@/lib/routing/itemSlug", () => ({
  allocateUniqueItemSlug: vi.fn(
    async (_shelfId: string, name: string) => `slug-${name}`,
  ),
}));
vi.mock("@/lib/routing/slugs", () => ({
  slugifyItemName: (s: string) => `slug-${s}`,
}));
vi.mock("@/core/collect/search", () => ({
  buildExactBarcodeSearchCondition: () => null,
}));
vi.mock("@/core/collect/searchFolded", () => ({
  buildItemSearchConditionsFolded: async () => [],
}));
vi.mock(
  "@/core/collect/jobs/scheduleMetadataRefresh",
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import("@/core/collect/jobs/scheduleMetadataRefresh")
      >();
    return {
      ...actual,
      startItemMetadataRefresh: h.startItemMetadataRefresh,
    };
  },
);
vi.mock("@/core/commerce/pricing/itemDisplay", () => ({
  itemPricesContextFromRecord: (item: { id: string }) => ({ id: item.id }),
  itemPricesContextFromPresentedShelfItem: (item: { id: string }) => ({
    id: item.id,
  }),
  readItemPrices: vi.fn().mockResolvedValue({
    priceNew: null,
    priceUsed: null,
    priceUsedCIB: null,
    priceLastUpdated: null,
  }),
  summarizeListItemPrices: vi.fn().mockResolvedValue(new Map()),
  shelfGridItemPriceFields: vi.fn((_context, batch) => ({
    priceNew: batch?.priceNew ?? null,
    priceUsed: batch?.priceUsed ?? null,
    priceUsedCIB: batch?.priceUsedCIB ?? null,
    priceEstimated: null,
    priceLastUpdated: batch?.priceLastUpdated ?? null,
  })),
}));

import { GET, POST, PATCH, DELETE } from "./route";
import { allocateUniqueItemSlug } from "@/lib/routing/itemSlug";

const USER = { user: { id: "u1", role: "user" } };
const ADMIN = { user: { id: "admin", role: "admin" } };
const GUEST = { user: { id: "g1", role: "guest" } };

function get(url: string) {
  return new NextRequest(`http://localhost${url}`);
}
function withBody(method: string, body: unknown) {
  return new NextRequest("http://localhost/api/items", {
    method,
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  for (const fn of [
    h.access,
    h.item.findUnique,
    h.item.findMany,
    h.item.create,
    h.item.update,
    h.item.delete,
    h.itemPresenceEvent.create,
    h.shelf.findUnique,
    h.resolveShelfId,
    h.resolveItemId,
    h.startItemMetadataRefresh,
    h.fetchAndStoreMetadata,
    h.downloadRemoteImage,
    h.storeMetadata,
    h.syncCroppedCoverAttachment,
  ]) {
    fn.mockReset();
  }
  h.resolveShelfId.mockImplementation(async (id: string) => id);
  h.resolveItemId.mockImplementation(async (id: string) => id);
  h.downloadRemoteImage.mockImplementation(async (u: string) => u);
  h.storeMetadata.mockResolvedValue({ id: "meta-seed" });
  h.syncCroppedCoverAttachment.mockResolvedValue({});
  h.startItemMetadataRefresh.mockResolvedValue({
    startedAt: new Date("2026-06-27T12:00:00.000Z"),
    generation: 1,
  });
  h.item.findMany.mockResolvedValue([]);
});

describe("GET /api/items — autorisation & cloisonnement", () => {
  it("un visiteur sans session lit en invité : la lecture ne renvoie pas 401", async () => {
    // `readSession` ne refuse jamais ; sans session il rend un invité anonyme.
    h.access.mockResolvedValue({ user: { id: "", role: "guest" } });
    h.item.findMany.mockResolvedValue([]);

    const res = await GET(get("/api/items?includeMetadata=false"));

    expect(res.status).toBe(200);
    expect(h.item.findMany.mock.calls[0][0].where.userId).toBe("owner-1");
  });

  it("403 sur l'item d'un autre user", async () => {
    h.access.mockResolvedValue(USER);
    h.item.findUnique.mockResolvedValue({
      id: "i1",
      userId: "u2",
      shelf: {},
    });

    const res = await GET(get("/api/items?id=i1"));

    expect(res.status).toBe(403);
  });

  it("autorise le guest sur la collection du propriétaire", async () => {
    h.access.mockResolvedValue(GUEST);
    h.item.findUnique.mockResolvedValue({
      id: "i1",
      userId: "owner-1",
      shelfId: "s1",
      shelf: {},
    });

    const res = await GET(get("/api/items?id=i1"));

    expect(res.status).toBe(200);
  });

  it("404 quand l'item n'existe pas", async () => {
    h.access.mockResolvedValue(USER);
    h.item.findUnique.mockResolvedValue(null);

    const res = await GET(get("/api/items?id=i1"));

    expect(res.status).toBe(404);
  });

  it("restreint la liste aux items de l'utilisateur (non admin)", async () => {
    h.access.mockResolvedValue(USER);
    h.item.findMany.mockResolvedValue([]);

    await GET(get("/api/items?includeMetadata=false"));

    expect(h.item.findMany.mock.calls[0][0].where.userId).toBe("u1");
  });

  it("borne la liste quand limit est fourni, sinon la renvoie entière", async () => {
    h.access.mockResolvedValue(USER);
    h.item.findMany.mockResolvedValue([]);

    await GET(get("/api/items?includeMetadata=false&limit=15"));
    await GET(get("/api/items?includeMetadata=false"));
    await GET(get("/api/items?includeMetadata=false&limit=abc"));
    await GET(get("/api/items?includeMetadata=false&limit=0"));
    await GET(get("/api/items?includeMetadata=false&limit=99999"));

    const takes = h.item.findMany.mock.calls.map((call) => call[0].take);
    expect(takes).toEqual([15, undefined, undefined, undefined, 500]);
  });

  it("le guest liste les items du propriétaire", async () => {
    h.access.mockResolvedValue(GUEST);
    h.item.findMany.mockResolvedValue([]);

    await GET(get("/api/items?includeMetadata=false"));

    expect(h.item.findMany.mock.calls[0][0].where.userId).toBe("owner-1");
  });

  it("admin voit tous les items (pas de filtre userId)", async () => {
    h.access.mockResolvedValue(ADMIN);
    h.item.findMany.mockResolvedValue([]);

    await GET(get("/api/items?includeMetadata=false"));

    expect(h.item.findMany.mock.calls[0][0].where.userId).toBeUndefined();
  });

  it("filtre par types d'étagère exclus ou inclus", async () => {
    h.access.mockResolvedValue(USER);
    h.item.findMany.mockResolvedValue([]);

    await GET(
      get("/api/items?excludeShelfTypes=books&shelfTypes=games,movies"),
    );

    expect(h.item.findMany.mock.calls[0][0].where.shelf).toEqual({
      type: { in: ["games", "movies"] },
    });

    h.item.findMany.mockClear();

    await GET(get("/api/items?excludeShelfTypes=books"));

    expect(h.item.findMany.mock.calls[0][0].where.shelf).toEqual({
      type: { notIn: ["books"] },
    });
  });

  it("renvoie 400 pour un type d'étagère invalide", async () => {
    h.access.mockResolvedValue(USER);

    const res = await GET(get("/api/items?shelfTypes=games,nope"));
    const payload = await res.json();

    expect(res.status).toBe(400);
    expect(payload.invalidShelfTypes).toEqual(["nope"]);
    expect(h.item.findMany).not.toHaveBeenCalled();
  });

  it("attache les prix aux listes d'items", async () => {
    const { summarizeListItemPrices } =
      await import("@/core/commerce/pricing/itemDisplay");

    h.access.mockResolvedValue(USER);
    h.item.findMany.mockResolvedValue([
      {
        id: "i1",
        name: "Game One",
        shelfId: "s1",
        shelf: { type: "games", name: "PS4" },
      },
    ]);
    vi.mocked(summarizeListItemPrices).mockResolvedValue(
      new Map([
        [
          "i1",
          {
            priceNew: null,
            priceUsed: 1200,
            priceUsedCIB: null,
            priceLastUpdated: null,
          },
        ],
      ]),
    );

    const res = await GET(get("/api/items"));
    const payload = await res.json();

    expect(payload[0].priceUsed).toBe(1200);
    expect(summarizeListItemPrices).toHaveBeenCalled();
  });
});

describe("POST /api/items — autorisation", () => {
  it("403 pour un invité", async () => {
    h.access.mockResolvedValue(GUEST);

    const res = await POST(withBody("POST", { shelfId: "s1", name: "X" }));

    expect(res.status).toBe(403);
    expect(h.item.create).not.toHaveBeenCalled();
  });

  it("400 quand shelfId manque", async () => {
    h.access.mockResolvedValue(USER);

    const res = await POST(withBody("POST", { name: "X" }));

    expect(res.status).toBe(400);
  });

  it("403 quand l'étagère appartient à un autre user (non admin)", async () => {
    h.access.mockResolvedValue(USER);
    h.shelf.findUnique.mockResolvedValue({
      type: "games",
      userId: "u2",
      name: "S",
    });

    const res = await POST(withBody("POST", { shelfId: "s1", name: "X" }));

    expect(res.status).toBe(403);
    expect(h.item.create).not.toHaveBeenCalled();
  });

  it("crée l'item pour le propriétaire avec son propre userId", async () => {
    h.access.mockResolvedValue(USER);
    h.shelf.findUnique.mockResolvedValue({
      type: "games",
      userId: "u1",
      name: "S",
    });
    h.item.create.mockResolvedValue({ id: "i1", shelf: {} });

    const res = await POST(
      withBody("POST", { shelfId: "s1", name: "X", fetchMetadata: false }),
    );

    expect(res.status).toBe(200);
    expect(h.item.create.mock.calls[0][0].data.userId).toBe("u1");
    expect(h.itemPresenceEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          itemId: "i1",
          kind: "acquired",
        }),
      }),
    );
  });

  it("crée un scellé avec skuKey, kind=sealed et snapshot acquired", async () => {
    h.access.mockResolvedValue(USER);
    h.shelf.findUnique.mockResolvedValue({
      type: "tcg",
      userId: "u1",
      name: "Lorcana",
    });
    h.item.create.mockResolvedValue({ id: "i-sealed", shelf: { type: "tcg" } });
    h.downloadRemoteImage.mockResolvedValue("/uploads/booster.webp");

    const res = await POST(
      withBody("POST", {
        shelfId: "s1",
        name: "Booster Chapter 1",
        kind: "sealed",
        skuKey: "lorcana::booster-chapter-1",
        skuName: "Booster Chapter 1",
        skuLanguage: "fr",
        catalogueKind: "booster",
        imageUrl: "https://cdn.example/booster.jpg",
        purchasePriceCents: 499,
        condition: "new",
        fetchMetadata: false,
      }),
    );

    expect(res.status).toBe(200);
    expect(h.item.create.mock.calls[0][0].data).toMatchObject({
      kind: "sealed",
      skuKey: "lorcana::booster-chapter-1",
      skuName: "Booster Chapter 1",
      skuLanguage: "fr",
      purchasePriceCents: 499,
      condition: "new",
      userId: "u1",
    });
    expect(h.itemPresenceEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          itemId: "i-sealed",
          kind: "acquired",
          snapshot: expect.objectContaining({
            skuKey: "lorcana::booster-chapter-1",
            catalogueKind: "booster",
            purchasePriceCents: 499,
          }),
        }),
      }),
    );
  });

  it("seed le metadataPreview du scan puis enqueue le refresh", async () => {
    h.access.mockResolvedValue(USER);
    h.shelf.findUnique.mockResolvedValue({
      type: "games",
      userId: "u1",
      name: "PlayStation 4",
    });
    h.item.create.mockResolvedValue({ id: "i1", shelf: { type: "games" } });
    h.item.findUnique.mockResolvedValue({
      id: "i1",
      name: "Giana Sisters",
      shelf: { type: "games" },
      metadata: { title: "Giana Sisters", attachments: [] },
    });

    const preview = {
      title: "Giana Sisters",
      imageUrl: "https://example.com/cover.jpg",
      attachments: [
        {
          type: "cover",
          source: "screenscraper",
          url: "https://example.com/cover.jpg",
        },
      ],
    };

    const res = await POST(
      withBody("POST", {
        shelfId: "s1",
        name: "Giana Sisters",
        barcode: "8718591181450",
        metadataPreview: preview,
      }),
    );

    expect(res.status).toBe(200);
    expect(h.storeMetadata).toHaveBeenCalledWith(
      "i1",
      preview,
      "games",
      "Giana Sisters",
      expect.objectContaining({
        deferImageLocalization: true,
        skipDeferredLocalizationSchedule: true,
      }),
    );
    expect(h.startItemMetadataRefresh).toHaveBeenCalled();
    expect(h.item.findUnique).toHaveBeenCalled();
  });
});

describe("corps de /api/items", () => {
  /** Charge de la fenêtre d'objet (`useItemModalSubmit`), création ou édition. */
  const form = {
    shelfId: "s1",
    name: "Catan",
    barcode: "",
    variant: null,
    description: "",
    condition: "used",
    presence: "owned",
    gradeStatus: "raw",
    imageUrl: null,
    coverMode: null,
    backgroundImageUrl: null,
    backImageUrl: null,
    spineImageUrl: "/uploads/tranche.webp",
    topImageUrl: null,
    endImageUrl: null,
    shinyEdition: true,
    purchasePriceCents: 1250,
    purchasedAt: "2026-01-02",
    absenceReason: null,
    absenceSince: null,
    absenceRecipient: null,
    absenceSource: null,
    absenceCarrier: null,
    absenceTracking: null,
    absenceOrderRef: null,
    absenceOrderUrl: null,
    absenceNote: null,
    absencePriceCents: null,
    absenceExpectedAt: null,
    gradeHouse: null,
    gradeLabel: null,
    gradeCertNo: null,
    gradedAt: null,
    refreshMetadata: true,
  };
  const faces = {
    front: { finish: "shiny" },
    spine: { url: "/uploads/tranche.webp" },
  };

  beforeEach(() => {
    h.access.mockResolvedValue(USER);
    h.resolveShelfId.mockImplementation(async (id: string) => id);
    h.resolveItemId.mockImplementation(async (id: string) => id);
    h.downloadRemoteImage.mockImplementation(async (url: string) => url);
    h.startItemMetadataRefresh.mockResolvedValue({ startedAt: new Date() });
    h.shelf.findUnique.mockResolvedValue({ type: "boardgames", userId: "u1" });
    h.item.create.mockResolvedValue({ id: "i1" });
    h.item.findUnique.mockResolvedValue({
      userId: "u1",
      shelfId: "s1",
      name: "Catan",
      presence: "owned",
    });
    h.item.update.mockResolvedValue({
      id: "i1",
      name: "Catan",
      shelf: { type: "boardgames", name: "Jeux" },
    });
  });

  it("crée avec la charge complète de la fenêtre d'objet", async () => {
    const res = await POST(
      withBody("POST", { ...form, metadataPreview: null }),
    );

    expect(res.status).toBe(200);
    expect(h.item.create.mock.calls[0]![0].data).toMatchObject({
      name: "Catan",
      purchasePriceCents: 1250,
      purchasedAt: new Date("2026-01-02"),
      presence: "owned",
      faces,
    });
  });

  it("modifie avec la charge complète de la fenêtre d'objet", async () => {
    const res = await PATCH(withBody("PATCH", { ...form, id: "i1" }));

    expect(res.status).toBe(200);
    expect(h.item.update.mock.calls[0]![0].data).toMatchObject({
      name: "Catan",
      description: "",
      barcode: "",
      variant: null,
      purchasePriceCents: 1250,
      presence: "owned",
      gradeStatus: "raw",
      faces,
    });
  });

  it("ne touche que les champs envoyés", async () => {
    await PATCH(withBody("PATCH", { id: "i1", barcode: "3558380126133" }));

    expect(h.item.update.mock.calls[0]![0].data).toEqual({
      barcode: "3558380126133",
    });
  });

  it("refuse en 400 un corps invalide, sans rien écrire", async () => {
    for (const body of [
      null,
      { name: "Catan" },
      { shelfId: "s1" },
      { shelfId: "s1", name: 3 },
      { shelfId: "s1", name: "Catan", barcode: 3558380126133 },
      { shelfId: "s1", name: "Catan", imageUrl: {} },
      { shelfId: "s1", name: "Catan", fetchMetadata: "non" },
    ]) {
      const res = await POST(withBody("POST", body));
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
    for (const body of [
      null,
      { name: "Catan" },
      { id: "i1", name: 3 },
      { id: "i1", imageUrl: ["a"] },
      { id: "i1", absenceNote: {} },
      { id: "i1", shinyEdition: "oui" },
    ]) {
      const res = await PATCH(withBody("PATCH", body));
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
    expect(h.item.create).not.toHaveBeenCalled();
    expect(h.item.update).not.toHaveBeenCalled();
  });
});

describe("PATCH /api/items — autorisation", () => {
  it("403 pour un invité", async () => {
    h.access.mockResolvedValue(GUEST);

    const res = await PATCH(withBody("PATCH", { id: "i1", name: "Y" }));

    expect(res.status).toBe(403);
    expect(h.item.update).not.toHaveBeenCalled();
  });

  it("403 quand l'item appartient à un autre user", async () => {
    h.access.mockResolvedValue(USER);
    h.item.findUnique.mockResolvedValue({
      userId: "u2",
      shelf: { type: "games" },
    });

    const res = await PATCH(withBody("PATCH", { id: "i1", name: "Y" }));

    expect(res.status).toBe(403);
    expect(h.item.update).not.toHaveBeenCalled();
  });

  it("un admin peut modifier l'item d'un autre user", async () => {
    h.access.mockResolvedValue(ADMIN);
    h.item.findUnique.mockResolvedValue({
      userId: "u2",
      shelf: { type: "games" },
    });
    h.item.update.mockResolvedValue({ id: "i1", shelf: { type: "games" } });

    const res = await PATCH(withBody("PATCH", { id: "i1", name: "Y" }));

    expect(res.status).toBe(200);
    expect(h.item.update).toHaveBeenCalled();
  });

  it("garde le slug quand le nom envoyé n'a pas changé", async () => {
    // Enregistrer la modale renvoie le nom tel quel : réallouer le slug
    // changeait l'URL d'un tirage (`disney25-f21-fr` → `fixeez-woody`) et la
    // page se renvoyait l'adresse en boucle.
    h.access.mockResolvedValue(USER);
    h.item.findUnique.mockResolvedValue({
      userId: "u1",
      shelfId: "s1",
      name: "Fixeez — Woody",
      printKey: "disney25-f21",
      shelf: { type: "tcg" },
    });
    h.item.update.mockResolvedValue({ id: "i1", shelf: { type: "tcg" } });

    vi.mocked(allocateUniqueItemSlug).mockClear();
    const res = await PATCH(
      withBody("PATCH", { id: "i1", name: "Fixeez — Woody" }),
    );

    expect(res.status).toBe(200);
    expect(allocateUniqueItemSlug).not.toHaveBeenCalled();
    expect(h.item.update.mock.calls[0]?.[0]?.data).not.toHaveProperty("slug");
  });

  it("réalloue le slug d'un tirage renommé avec son identité de tirage", async () => {
    h.access.mockResolvedValue(USER);
    h.item.findUnique.mockResolvedValue({
      userId: "u1",
      shelfId: "s1",
      name: "Fixeez — Woody",
      printKey: "disney25-f21",
      variant: null,
      language: "fr",
      setCode: null,
      shelf: { type: "tcg" },
    });
    h.item.update.mockResolvedValue({ id: "i1", shelf: { type: "tcg" } });

    vi.mocked(allocateUniqueItemSlug).mockClear();
    await PATCH(withBody("PATCH", { id: "i1", name: "Woody" }));

    expect(allocateUniqueItemSlug).toHaveBeenCalledWith(
      "s1",
      "Woody",
      expect.objectContaining({
        print: expect.objectContaining({
          printKey: "disney25-f21",
          language: "fr",
        }),
      }),
    );
  });

  it("mappe les états retirés (likeNew) et refuse les valeurs inconnues", async () => {
    h.access.mockResolvedValue(USER);
    h.item.findUnique.mockResolvedValue({
      userId: "u1",
      shelfId: "s1",
      shelf: { type: "games" },
    });
    h.item.update.mockResolvedValue({ id: "i1", shelf: { type: "games" } });

    const legacy = await PATCH(
      withBody("PATCH", { id: "i1", condition: "likeNew" }),
    );
    expect(legacy.status).toBe(200);
    expect(h.item.update.mock.calls[0][0].data.condition).toBe("new");

    h.item.update.mockClear();
    const invalid = await PATCH(
      withBody("PATCH", { id: "i1", condition: "mint" }),
    );
    expect(invalid.status).toBe(400);
    expect(h.item.update).not.toHaveBeenCalled();
  });

  it("enregistre une note de prêt (à qui + quand) via le modèle absence", async () => {
    h.access.mockResolvedValue(USER);
    h.item.findUnique.mockResolvedValue({
      userId: "u1",
      shelfId: "s1",
      presence: "owned",
      absenceReason: null,
      shelf: { type: "games" },
    });
    h.item.update.mockResolvedValue({ id: "i1", shelf: { type: "games" } });

    const res = await PATCH(
      withBody("PATCH", {
        id: "i1",
        loanedTo: "Alice",
        loanedAt: "2026-09-01",
      }),
    );

    expect(res.status).toBe(200);
    expect(h.item.update.mock.calls[0][0].data).toMatchObject({
      presence: "away",
      absenceReason: "loaned",
      absenceRecipient: "Alice",
      absenceSince: expect.any(Date),
    });
    expect(h.itemPresenceEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        itemId: "i1",
        kind: "departed",
        toPresence: "away",
        reason: "loaned",
      }),
    });
  });

  it("efface l'absence quand le destinataire de prêt est vide", async () => {
    h.access.mockResolvedValue(USER);
    h.item.findUnique.mockResolvedValue({
      userId: "u1",
      shelfId: "s1",
      presence: "away",
      absenceReason: "loaned",
      absenceRecipient: "Alice",
      shelf: { type: "games" },
    });
    h.item.update.mockResolvedValue({ id: "i1", shelf: { type: "games" } });

    const res = await PATCH(
      withBody("PATCH", { id: "i1", loanedTo: "", loanedAt: "2026-09-01" }),
    );

    expect(res.status).toBe(200);
    expect(h.item.update.mock.calls[0][0].data).toMatchObject({
      presence: "owned",
      absenceReason: null,
      absenceRecipient: null,
      absenceSince: null,
    });
    expect(h.itemPresenceEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        itemId: "i1",
        kind: "returned",
        fromPresence: "away",
        toPresence: "owned",
      }),
    });
  });

  it("met à jour le titre dans les métadonnées de l'item si elles existent", async () => {
    h.access.mockResolvedValue(USER);
    h.item.findUnique.mockResolvedValue({
      userId: "u1",
      shelf: { type: "games" },
    });
    h.item.update.mockResolvedValue({
      id: "i1",
      metadataId: "m1",
      metadata: { id: "m1", title: "Old Title" },
      shelf: { type: "games" },
    });

    const res = await PATCH(withBody("PATCH", { id: "i1", name: "New Title" }));

    expect(res.status).toBe(200);
    expect(h.item.update).toHaveBeenCalled();
    expect(h.metadata.update).toHaveBeenCalledWith({
      where: { id: "m1" },
      data: { title: "New Title" },
    });
  });

  it("résout l'item avec l'étagère source quand il est déplacé par slug", async () => {
    h.access.mockResolvedValue(USER);
    h.resolveShelfId.mockResolvedValue("target-shelf-id");
    h.resolveItemId.mockResolvedValue("item-id");
    h.item.findUnique.mockResolvedValue({
      userId: "u1",
      shelfId: "source-shelf-id",
      name: "Aladdin",
      barcode: null,
      imageUrl: null,
      backgroundImageUrl: null,
      shelf: { type: "movies", name: "DVD" },
    });
    h.item.update.mockResolvedValue({
      id: "item-id",
      shelfId: "target-shelf-id",
      name: "Aladdin",
      barcode: null,
      shelf: { type: "movies", name: "DVD Disney" },
    });

    const res = await PATCH(
      new NextRequest("http://localhost/api/items?shelfId=dvd", {
        method: "PATCH",
        body: JSON.stringify({
          id: "aladdin",
          name: "Aladdin",
          shelfId: "dvd-disney",
        }),
      }),
    );

    expect(res.status).toBe(200);
    expect(h.resolveShelfId).toHaveBeenCalledWith("dvd-disney", "u1");
    expect(h.resolveItemId).toHaveBeenCalledWith("aladdin", "dvd", "u1");
    expect(h.item.update.mock.calls[0][0].where.id).toBe("item-id");
    expect(h.item.update.mock.calls[0][0].data.shelfId).toBe("target-shelf-id");
    expect(h.startItemMetadataRefresh).toHaveBeenCalled();
  });
});

describe("DELETE /api/items — autorisation", () => {
  it("403 pour un invité", async () => {
    h.access.mockResolvedValue(GUEST);

    const res = await DELETE(get("/api/items?id=i1"));

    expect(res.status).toBe(403);
    expect(h.item.delete).not.toHaveBeenCalled();
  });

  it("400 quand id manque", async () => {
    h.access.mockResolvedValue(USER);

    const res = await DELETE(get("/api/items"));

    expect(res.status).toBe(400);
  });

  it("403 quand l'item appartient à un autre user", async () => {
    h.access.mockResolvedValue(USER);
    h.item.findUnique.mockResolvedValue({ userId: "u2" });

    const res = await DELETE(get("/api/items?id=i1"));

    expect(res.status).toBe(403);
    expect(h.item.delete).not.toHaveBeenCalled();
  });

  it("supprime l'item de son propriétaire", async () => {
    h.access.mockResolvedValue(USER);
    h.item.findUnique.mockResolvedValue({ userId: "u1" });
    h.item.delete.mockResolvedValue({});

    const res = await DELETE(get("/api/items?id=i1"));

    expect(res.status).toBe(200);
    expect(h.item.delete).toHaveBeenCalled();
  });
});
