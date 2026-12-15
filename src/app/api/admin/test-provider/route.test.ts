import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ run: vi.fn() }));

vi.mock("@/lib/auth", () => ({
  requireAdmin: async () => ({ user: { id: "u1", role: "admin" } }),
}));
vi.mock("@/core/enrich", () => ({}));
vi.mock("@/core/catalog/catalog", () => ({
  testProviderHandlers: {
    demo: { label: "Démo", kind: "prices", run: h.run },
  },
}));

import { POST } from "./route";

function post(body: unknown) {
  return POST(
    new NextRequest("http://localhost/api/admin/test-provider", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

describe("POST /api/admin/test-provider", () => {
  beforeEach(() => {
    h.run.mockReset().mockResolvedValue([]);
  });

  it("lance la source demandée", async () => {
    const res = await post({ provider: "demo", query: "Catan", type: null });

    expect(res.status).toBe(200);
    expect(h.run).toHaveBeenCalledWith("Catan", null);
  });

  it("refuse en 400 un corps invalide", async () => {
    for (const body of [
      "pas du json",
      {},
      { provider: "demo" },
      { provider: "inconnue", query: "Catan" },
      { provider: "demo", query: { $ne: "" } },
      { provider: "demo", query: "Catan", type: 3 },
    ]) {
      expect((await post(body)).status, JSON.stringify(body)).toBe(400);
    }
    expect(h.run).not.toHaveBeenCalled();
  });
});
