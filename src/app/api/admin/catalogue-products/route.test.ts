import { NextResponse } from "next/server";
import { expect, it, vi } from "vitest";

const { requireAdmin, listCatalogueProducts } = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  listCatalogueProducts: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ requireAdmin }));
vi.mock("@/lib/admin/catalogueProducts", () => ({ listCatalogueProducts }));

import { GET } from "./route";

it("returns the admin denial before resolving the pack", async () => {
  const denial = NextResponse.json(
    { error: "Admin access required" },
    { status: 403 },
  );
  requireAdmin.mockResolvedValue(denial);
  listCatalogueProducts.mockClear();

  expect(
    await GET(new Request("http://localhost/api/admin/catalogue-products")),
  ).toBe(denial);
  expect(listCatalogueProducts).not.toHaveBeenCalled();
});

it("resolves aliases and keeps existing paging and flag semantics", async () => {
  requireAdmin.mockResolvedValue({});
  listCatalogueProducts.mockReturnValue({ products: [], total: 0 });

  const response = await GET(
    new Request(
      "http://localhost/api/admin/catalogue-products?pack=FusionWorld&offset=no&limit=10&q=&contentsUnknown=1&missingPrice=false",
    ),
  );

  expect(response.status).toBe(200);
  expect(listCatalogueProducts).toHaveBeenLastCalledWith({
    pack: "dragonball/fw",
    offset: 0,
    limit: 10,
    q: "",
    contentsUnknown: true,
    missingPrice: undefined,
  });
});

it("rejects unknown packs after checking admin access", async () => {
  requireAdmin.mockResolvedValue({});
  listCatalogueProducts.mockClear();

  const response = await GET(
    new Request(
      "http://localhost/api/admin/catalogue-products?pack=unknown-pack",
    ),
  );

  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({
    error: "pack must be a Catalogue pack id",
  });
  expect(listCatalogueProducts).not.toHaveBeenCalled();
});
