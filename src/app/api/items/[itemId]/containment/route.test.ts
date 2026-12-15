import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  findUnique: vi.fn(),
  createLink: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  readSession: vi.fn(),
  requireOwner: async () => ({ user: { id: "u1", role: "user" } }),
}));
vi.mock("@/lib/routing/resolveIds", () => ({
  resolveItemId: async (id: string) => id,
}));
vi.mock("@/core/collect/present", () => ({
  presentItemFromStorage: (item: { id: string }) => ({ id: item.id }),
}));
vi.mock("@/lib/collect/sealedProductsLoad", () => ({
  loadSealedProductEntries: () => [
    {
      slug: "deck",
      behavior: "known_bundle",
      contentsKnown: true,
      prints: [{ printKey: "lorcana:1-1" }],
      guaranteedPrints: [{ printKey: "lorcana:1-1", qty: 1 }],
    },
  ],
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    item: { findUnique: h.findUnique },
    $transaction: (work: (tx: unknown) => unknown) =>
      work({
        itemPresenceEvent: { create: async () => ({ id: "e1" }) },
        itemContainmentLink: { create: h.createLink },
      }),
  },
}));

import { POST } from "./route";

const rows: Record<string, object> = {
  card: {
    id: "card",
    userId: "u1",
    shelfId: "s1",
    kind: "card",
    printKey: "lorcana:1-1",
    presence: "owned",
    containmentAsChild: [],
  },
  box: {
    id: "box",
    userId: "u1",
    shelfId: "s1",
    kind: "sealed",
    name: "Deck",
    skuKey: "lorcana::deck",
    openedAt: new Date(),
    presence: "owned",
    containmentAsParent: [],
  },
};

function post(body: unknown) {
  return POST(
    new NextRequest("http://localhost/api/items/card/containment", {
      method: "POST",
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ itemId: "card" }) },
  );
}

describe("POST /api/items/[itemId]/containment", () => {
  beforeEach(() => {
    h.createLink.mockReset();
    h.findUnique
      .mockReset()
      .mockImplementation(async ({ where }) => rows[where.id] ?? null);
  });

  it("rattache la carte au scellé demandé", async () => {
    const res = await post({ parentId: " box " });

    expect(await res.json()).toEqual({ item: { id: "card" }, parentId: "box" });
    expect(h.createLink).toHaveBeenCalledOnce();
  });

  it("refuse en 400 un corps invalide, avec sa raison", async () => {
    for (const body of [null, {}, { parentId: " " }, { parentId: 3 }]) {
      const res = await post(body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect((await res.json()).reason).toBe("missing_parent");
    }
    expect(h.createLink).not.toHaveBeenCalled();
  });
});
