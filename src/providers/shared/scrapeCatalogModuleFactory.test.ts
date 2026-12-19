import { beforeEach, describe, expect, it, vi } from "vitest";

const fetchShopifyProductByUrl = vi.fn();
const searchShopifyProduct = vi.fn();
const readRetailPriceEvidence = vi.fn();
const promoteRetailPriceEvidence = vi.fn();

vi.mock("@/providers/shopify/fetch", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/providers/shopify/fetch")>();
  return {
    ...actual,
    fetchShopifyProductByUrl: (...args: unknown[]) =>
      fetchShopifyProductByUrl(...args),
    searchShopifyProduct: (...args: unknown[]) => searchShopifyProduct(...args),
  };
});

vi.mock("@/core/enrich/retailPriceEvidence", () => ({
  readRetailPriceEvidence: (...args: unknown[]) =>
    readRetailPriceEvidence(...args),
  promoteRetailPriceEvidence: (...args: unknown[]) =>
    promoteRetailPriceEvidence(...args),
}));

import { PROVIDER_MODULES } from "@/core/catalog/catalog";
import { barcodeHitFromSearch } from "@/providers/shared/scrapeCatalogModuleFactory";
import {
  createEmptyBarcodeLookupPayload,
  type BarcodeLookupPayload,
} from "@/core/identify/lookup/payload";
import { barcodeLookupSlotDefaults } from "@/core/catalog/barcodePrices";
import type { BarcodePriceRefreshContext } from "@/types/providerModule";

const latelierdesjeuxModule = PROVIDER_MODULES.find(
  (module) => module.info.id === "latelierdesjeux",
)!;

const monsieurdeModule = PROVIDER_MODULES.find(
  (module) => module.info.id === "monsieurde",
)!;

function refreshCtx(
  overrides: Partial<BarcodePriceRefreshContext> = {},
): BarcodePriceRefreshContext {
  return {
    shelfType: "boardgames",
    barcodes: ["3421272109517"],
    primaryTitle: "Mille Sabords",
    titles: ["Mille Sabords"],
    acceptanceTitles: ["Mille Sabords"],
    cleanedBarcode: "3421272109517",
    primaryName: "Mille Sabords",
    fallbackNames: [],
    leDenicheurQueries: [],
    isPal: false,
    isClassics: false,
    ...overrides,
  };
}

describe("scrape catalog factory — scan DetailYield", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    readRetailPriceEvidence.mockResolvedValue(null);
    promoteRetailPriceEvidence.mockResolvedValue(undefined);
  });

  it("extracts Shopify scan offers with sourceUrl from retailer hits", () => {
    const payload: BarcodeLookupPayload = {
      ...createEmptyBarcodeLookupPayload(barcodeLookupSlotDefaults()),
      retailers: [
        {
          providerId: "latelierdesjeux",
          providerName: "L'Atelier des Jeux",
          title: "Mille Sabords",
          priceCents: 2490,
          productUrl: "https://latelierdesjeux.fr/products/mille-sabords",
          types: ["boardgames"],
        },
      ],
    };

    const offers = latelierdesjeuxModule.extractScanPriceOffers!(
      payload,
      "boardgames",
    );
    expect(offers).toHaveLength(1);
    expect(offers[0]?.sourceUrl).toContain("/products/mille-sabords");
    expect(offers[0]?.priceCents).toBe(2490);
    expect(promoteRetailPriceEvidence).toHaveBeenCalled();
  });

  it("extracts PrestaShop scan offers with sourceUrl from retailer hits", () => {
    const payload: BarcodeLookupPayload = {
      ...createEmptyBarcodeLookupPayload(barcodeLookupSlotDefaults()),
      retailers: [
        {
          providerId: "monsieurde",
          providerName: "Monsieur de",
          title: "Catan",
          priceCents: 4590,
          productUrl: "https://www.monsieurde.fr/catan.html",
          types: ["boardgames"],
        },
      ],
    };

    const offers = monsieurdeModule.extractScanPriceOffers!(
      payload,
      "boardgames",
    );
    expect(offers).toHaveLength(1);
    expect(offers[0]?.sourceUrl).toContain("monsieurde.fr");
  });
});

describe("scrape catalog factory — Shopify gap-fill refresh", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    readRetailPriceEvidence.mockResolvedValue(null);
    promoteRetailPriceEvidence.mockResolvedValue(undefined);
  });

  it("reuses fresh ProviderEvidence without HTTP", async () => {
    readRetailPriceEvidence.mockResolvedValueOnce({
      priceCents: 2490,
      condition: "new",
      productName: "Mille Sabords",
      sourceUrl: "https://latelierdesjeux.fr/products/mille-sabords",
    });

    const offers = await latelierdesjeuxModule.refreshBarcodePriceOffers!(
      refreshCtx({
        providerProductUrls: [
          {
            providerKey: "latelierdesjeux",
            url: "https://latelierdesjeux.fr/products/mille-sabords",
          },
        ],
      }),
    );

    expect(fetchShopifyProductByUrl).not.toHaveBeenCalled();
    expect(searchShopifyProduct).not.toHaveBeenCalled();
    expect(offers).toHaveLength(1);
    expect(offers[0]?.priceCents).toBe(2490);
  });

  it("uses a pinned product URL before barcode search", async () => {
    fetchShopifyProductByUrl.mockResolvedValue({
      title: "Mille Sabords",
      priceCents: 2490,
      productUrl: "https://latelierdesjeux.fr/products/mille-sabords",
    });

    const offers = await latelierdesjeuxModule.refreshBarcodePriceOffers!(
      refreshCtx({
        providerProductUrls: [
          {
            providerKey: "latelierdesjeux",
            url: "https://latelierdesjeux.fr/products/mille-sabords",
          },
        ],
      }),
    );

    expect(fetchShopifyProductByUrl).toHaveBeenCalled();
    expect(searchShopifyProduct).not.toHaveBeenCalled();
    expect(offers).toHaveLength(1);
    expect(offers[0]?.sourceUrl).toContain("latelierdesjeux.fr");
    expect(promoteRetailPriceEvidence).toHaveBeenCalled();
  });
});

describe("barcodeHitFromSearch", () => {
  const config = {
    id: "boutique",
    label: "Boutique",
    baseUrl: "https://boutique.example",
    types: [],
  };
  const EAN = "3421272109517";

  it("rend la fiche trouvée par code-barres quand son code-barres concorde", async () => {
    const search = vi.fn(async () => ({
      title: "Mille Sabords",
      barcode: EAN,
      priceCents: 2490,
      productUrl: "https://boutique.example/products/mille-sabords",
    }));
    await expect(barcodeHitFromSearch(search, config, EAN)).resolves.toEqual({
      title: "Mille Sabords",
      imageUrl: null,
      productUrl: "https://boutique.example/products/mille-sabords",
      priceCents: 2490,
    });
    expect(search).toHaveBeenCalledWith(config, "", EAN);
  });

  it("refuse une fiche d'un autre code-barres", async () => {
    const search = vi.fn(async () => ({
      title: "Autre jeu",
      barcode: "3760146642004",
      productUrl: "https://boutique.example/products/autre",
    }));
    await expect(barcodeHitFromSearch(search, config, EAN)).resolves.toBeNull();
  });

  it("rend null sur une erreur réseau", async () => {
    const search = vi.fn(async () => {
      throw new Error("503");
    });
    await expect(barcodeHitFromSearch(search, config, EAN)).resolves.toBeNull();
  });
});
