import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ refresh: vi.fn(), reset: vi.fn() }));

vi.mock("@/lib/auth", () => ({
  requireOwner: async () => ({ user: { id: "u1", role: "user" } }),
}));
vi.mock("@/lib/routing/resolveIds", () => ({
  resolveItemId: async (id: string) => id,
}));
vi.mock("@/core/collect/present", () => ({
  presentItemFromStorage: (item: { id: string }) => ({ id: item.id }),
}));
vi.mock("@/core/collect/jobs/scheduleMetadataRefresh", () => ({
  startItemMetadataRefresh: h.refresh,
}));
vi.mock("@/core/collect/resetItemMetadata", () => ({
  resetItemMetadata: h.reset,
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    item: {
      findUnique: async () => ({
        id: "i1",
        userId: "u1",
        name: "Catan",
        barcode: null,
        shelf: { type: "boardgames", name: "Jeux" },
        metadata: null,
      }),
    },
  },
}));

import { POST } from "./route";

function post(body?: unknown) {
  return POST(
    new NextRequest("http://localhost/api/items/i1/metadata", {
      method: "POST",
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    { params: Promise.resolve({ itemId: "i1" }) },
  );
}

describe("POST /api/items/[itemId]/metadata", () => {
  beforeEach(() => {
    h.reset.mockReset();
    h.refresh.mockReset().mockResolvedValue({ startedAt: new Date() });
  });

  it("accepte un corps vide, une recherche et une réinitialisation", async () => {
    expect((await post()).status).toBe(202);
    expect((await post({})).status).toBe(202);
    expect(h.reset).not.toHaveBeenCalled();

    await post({ lookupQuery: "Les Colons de Catane", reset: true });
    expect(h.reset).toHaveBeenCalledWith("i1");
    expect(h.refresh).toHaveBeenLastCalledWith(
      expect.objectContaining({ lookupQuery: "Les Colons de Catane" }),
    );
  });

  it("refuse en 400 un corps invalide, sans réinitialiser la fiche", async () => {
    for (const body of [null, { lookupQuery: 3 }, { reset: "true" }]) {
      expect((await post(body)).status, JSON.stringify(body)).toBe(400);
    }
    expect(h.reset).not.toHaveBeenCalled();
    expect(h.refresh).not.toHaveBeenCalled();
  });
});
