import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ remove: vi.fn() }));

vi.mock("@/lib/auth", () => ({
  requireOwner: async () => ({ user: { id: "u1", role: "user" } }),
}));
vi.mock("@/lib/routing/resolveIds", () => ({
  resolveItemId: async (id: string) => id,
}));
vi.mock("@/core/collect/present", () => ({
  presentItemFromStorage: (item: { id: string }) => ({ id: item.id }),
}));
vi.mock("@/core/collect/removeItemMediaImage", () => ({
  removeItemMediaImage: h.remove,
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: { item: { findUnique: async () => ({ id: "i1", userId: "u1" }) } },
}));

import { DELETE } from "./route";

function remove(body?: unknown) {
  return DELETE(
    new NextRequest("http://localhost/api/items/i1/media", {
      method: "DELETE",
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    { params: Promise.resolve({ itemId: "i1" }) },
  );
}

describe("DELETE /api/items/[itemId]/media", () => {
  beforeEach(() => {
    h.remove.mockReset().mockResolvedValue({ removedAttachmentIds: [] });
  });

  it("retire l'image demandée", async () => {
    expect((await remove({ url: " /uploads/a.webp " })).status).toBe(200);
    expect(h.remove).toHaveBeenCalledWith({
      itemId: "i1",
      url: "/uploads/a.webp",
    });
  });

  it("refuse en 400 un corps invalide", async () => {
    for (const body of [undefined, null, {}, { url: " " }, { url: ["a"] }]) {
      const res = await remove(body);
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
    expect(await (await remove({})).json()).toMatchObject({
      error: "url is required",
    });
    expect(h.remove).not.toHaveBeenCalled();
  });
});
