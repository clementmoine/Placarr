import { NextResponse } from "next/server";
import { expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  listCatalogueCards: vi.fn(),
  listCatalogueProducts: vi.fn(),
  listPackDocuments: vi.fn(),
  listPackStorytelling: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock("@/lib/admin/catalogueCards", () => ({
  listCatalogueCards: mocks.listCatalogueCards,
}));
vi.mock("@/lib/admin/catalogueProducts", () => ({
  listCatalogueProducts: mocks.listCatalogueProducts,
}));
vi.mock("@/lib/admin/packDocuments", () => ({
  listPackDocuments: mocks.listPackDocuments,
}));
vi.mock("@/lib/admin/packStorytelling", () => ({
  listPackStorytelling: mocks.listPackStorytelling,
}));

import { GET } from "./route";

it("compte ce que chaque onglet affiche sans filtre", async () => {
  mocks.requireAdmin.mockResolvedValue({});
  mocks.listCatalogueCards.mockResolvedValue({ cards: [], total: 120 });
  mocks.listCatalogueProducts.mockReturnValue({ products: [], total: 8 });
  mocks.listPackDocuments.mockReturnValue([{}, {}]);
  mocks.listPackStorytelling.mockReturnValue([]);

  const response = await GET(
    new Request(
      "http://localhost/api/admin/catalogue-counts?pack=pokemon&lang=fr",
    ),
  );

  expect(await response.json()).toEqual({
    all: 120,
    sealed: 8,
    documents: 2,
    stories: 0,
  });
  expect(mocks.listCatalogueCards).toHaveBeenCalledWith({
    pack: "pokemon",
    preferLang: "fr",
    locales: "preferred",
    limit: 1,
  });
});

it("refuse sans droit admin, avant tout comptage", async () => {
  const denial = NextResponse.json({ error: "no" }, { status: 403 });
  mocks.requireAdmin.mockResolvedValue(denial);
  mocks.listCatalogueCards.mockClear();
  expect(
    await GET(new Request("http://localhost/api/admin/catalogue-counts")),
  ).toBe(denial);
  expect(mocks.listCatalogueCards).not.toHaveBeenCalled();
});
