import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ update: vi.fn() }));

vi.mock("@/lib/auth", () => ({
  requireOwner: async () => ({ user: { id: "u1", role: "user" } }),
}));
vi.mock("@/lib/routing/resolveIds", () => ({
  resolveItemId: async (id: string) => id,
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    item: {
      findUnique: async () => ({ id: "i1", userId: "u1", faces: {} }),
      update: h.update,
    },
  },
}));

import { PUT } from "./route";

const url = "/uploads/a.webp";
const hash = "01".repeat(32);

function put(body: unknown) {
  return PUT(
    new NextRequest("http://localhost/api/items/i1/faces", {
      method: "PUT",
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ itemId: "i1" }) },
  );
}

describe("PUT /api/items/[itemId]/faces", () => {
  beforeEach(() => h.update.mockReset());

  it("enregistre l'empreinte de la face avant", async () => {
    expect((await put({ fingerprint: { url, hash } })).status).toBe(200);
    expect(h.update).toHaveBeenCalledWith({
      where: { id: "i1" },
      data: { faces: { front: { fingerprint: { url, hash } } } },
    });
  });

  it("refuse en 400 un corps invalide", async () => {
    for (const body of [
      null,
      {},
      { fingerprint: { url } },
      { fingerprint: { url: 3, hash } },
      { fingerprint: { url, hash: "0101" } },
    ]) {
      const res = await put(body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect((await res.json()).error).toBe(
        "fingerprint { url, hash } is required",
      );
    }
    expect(h.update).not.toHaveBeenCalled();
  });
});
