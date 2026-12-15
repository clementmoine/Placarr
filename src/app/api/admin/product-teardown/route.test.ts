import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ resolveBarcode: vi.fn() }));

vi.mock("@/lib/auth", () => ({
  requireAdmin: async () => ({ user: { id: "u1", role: "admin" } }),
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    barcodeCache: { findUnique: async () => null },
    item: { findFirst: async () => null },
  },
}));
vi.mock("@/core/identify/resolver", () => ({
  resolveBarcode: h.resolveBarcode,
}));
vi.mock("@/core/catalog/teardown", () => ({
  buildTeardownBarcodeProviderTasks: () => [],
  buildTeardownMetadataProviderTasks: () => [],
}));

import { POST } from "./route";

function post(body: unknown) {
  return POST(
    new NextRequest("http://localhost/api/admin/product-teardown", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

describe("POST /api/admin/product-teardown", () => {
  beforeEach(() => {
    h.resolveBarcode.mockReset().mockResolvedValue(null);
  });

  it("accepte ce que l'écran d'analyse envoie", async () => {
    const res = await post({
      barcode: "3558380126133",
      name: "",
      type: null,
      platform: "",
      providers: ["all", "demo"],
      refresh: true,
    });

    expect(res.status).toBe(200);
    expect((await res.json()).input).toEqual({
      barcode: "3558380126133",
      name: "",
      type: "auto",
      platform: null,
      providers: ["demo"],
    });
    expect(h.resolveBarcode).toHaveBeenCalledWith("3558380126133", null, {
      refresh: true,
      platformHint: null,
    });
  });

  it("refuse en 400 un corps invalide", async () => {
    for (const body of [
      "pas du json",
      {},
      { barcode: 3558380126133 },
      { name: {} },
      { name: "Catan", providers: "demo" },
      { name: "Catan", refresh: "non" },
    ]) {
      expect((await post(body)).status, JSON.stringify(body)).toBe(400);
    }
    expect(h.resolveBarcode).not.toHaveBeenCalled();
  });
});
