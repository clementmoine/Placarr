import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ decide: vi.fn() }));

vi.mock("@/lib/auth", () => ({
  readSession: vi.fn(),
  requireOwner: async () => ({ user: { id: "u1", role: "user" } }),
}));
vi.mock("@/lib/routing/resolveIds", () => ({
  resolveItemId: async (id: string) => id,
}));
vi.mock("@/core/collect/jobs/catalogAutoLink", () => ({
  CatalogLinkActionError: class extends Error {},
  decideItemCatalogLink: h.decide,
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    item: { findUnique: async () => ({ id: "i1", userId: "u1" }) },
    itemCatalogLink: { findMany: async () => [] },
  },
}));

import { POST } from "./route";

function post(body: unknown) {
  return POST(
    new NextRequest("http://localhost/api/items/i1/catalog-link", {
      method: "POST",
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ itemId: "i1" }) },
  );
}

describe("POST /api/items/[itemId]/catalog-link", () => {
  beforeEach(() => h.decide.mockReset());

  it("transmet la décision", async () => {
    for (const action of ["accept", "reject", "revert"]) {
      expect((await post({ linkId: " l1 ", action })).status).toBe(200);
      expect(h.decide).toHaveBeenLastCalledWith({
        itemId: "i1",
        linkId: "l1",
        action,
      });
    }
  });

  it("refuse en 400 un corps invalide", async () => {
    for (const body of [
      null,
      {},
      { linkId: "l1" },
      { linkId: "l1", action: "delete" },
      { linkId: 3, action: "accept" },
    ]) {
      const res = await post(body);
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
    expect(h.decide).not.toHaveBeenCalled();
  });
});
