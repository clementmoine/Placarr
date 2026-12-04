import { describe, expect, it, vi } from "vitest";

import { createShopifyResolver } from "./resolver";
import type { ShopifyRetailerConfig } from "./types";

vi.mock("./fetch", () => ({
  searchShopifyProduct: vi.fn(),
  searchShopifyHits: vi.fn(),
}));

import { searchShopifyHits, searchShopifyProduct } from "./fetch";

const CONFIG: ShopifyRetailerConfig = {
  id: "latelierdesjeux",
  label: "L'Atelier des Jeux",
  baseUrl: "https://www.latelierdesjeux.com",
  types: ["boardgames"],
};

describe("createShopifyResolver", () => {
  it("iterates lookup queries and accepts only catalog candidates", async () => {
    vi.mocked(searchShopifyHits)
      .mockResolvedValueOnce([
        {
          title: "Totally Unrelated Game",
          productUrl: "https://example.com/products/unrelated",
          galleryImages: [],
          source: CONFIG.id,
        },
      ])
      .mockResolvedValueOnce([
        {
          title: "Mille Sabords",
          productUrl: "https://example.com/products/mille-sabords",
          galleryImages: [],
          source: CONFIG.id,
        },
      ]);

    const resolve = createShopifyResolver(CONFIG);
    const result = await resolve({
      name: "Mille Sabords",
      lookupQueries: ["Mille Sabords bruit", "Mille Sabords"],
    });

    expect(result?.title).toBe("Mille Sabords");
    expect(searchShopifyHits).toHaveBeenCalledTimes(2);
  });

  it("requires barcode confirmation on the barcode path", async () => {
    vi.mocked(searchShopifyProduct).mockResolvedValue({
      title: "Wrong Product",
      barcode: "1111111111111",
      productUrl: "https://example.com/products/wrong",
      galleryImages: [],
      source: CONFIG.id,
    });

    const resolve = createShopifyResolver(CONFIG);
    const result = await resolve({
      name: "Mille Sabords",
      barcode: "3421272109517",
    });

    expect(result).toBeNull();
  });

  it("rejects title-only hits when the item barcode is not confirmed", async () => {
    vi.mocked(searchShopifyHits).mockResolvedValue([
      {
        title: "Mille Sabords",
        productUrl: "https://example.com/products/mille-sabords",
        galleryImages: [],
        source: CONFIG.id,
      },
    ]);

    const resolve = createShopifyResolver(CONFIG);
    const result = await resolve({
      name: "Mille Sabords",
      barcode: "3421272109517",
      lookupQueries: ["Mille Sabords"],
    });

    expect(result).toBeNull();
  });
});

describe("createShopifyResolver — fiches ouvertes", () => {
  it("sans code-barres, ne fait charger que les handles proches de la demande", async () => {
    vi.mocked(searchShopifyHits).mockReset().mockResolvedValue([]);

    await createShopifyResolver(CONFIG)({
      name: "Zombie - 60 minutes pour vous échapper",
      shelfName: "Escape box",
      lookupQueries: ["Zombie - 60 minutes pour vous échapper"],
    });

    const worthOpening = vi.mocked(searchShopifyHits).mock.calls[0]?.[4];
    expect(worthOpening).toBeTypeOf("function");
    expect(worthOpening?.("zombicide-saison-1-2eme-edition")).toBe(false);
    expect(
      worthOpening?.("escape-box-zombie-60-minutes-pour-vous-echapper"),
    ).toBe(true);
    // Déjà chargée : pas une seconde fois.
    expect(
      worthOpening?.("escape-box-zombie-60-minutes-pour-vous-echapper"),
    ).toBe(false);
  });
});
