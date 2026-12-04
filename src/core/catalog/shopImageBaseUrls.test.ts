import { describe, expect, it } from "vitest";

import { PROVIDERS } from "@/core/catalog/catalog";
import { PRESTASHOP_RETAILER_CONFIGS } from "@/providers/prestashop/configs";
import { SHOPIFY_RETAILER_CONFIGS } from "@/providers/shopify/configs";

import { SHOP_IMAGE_BASE_URLS } from "./shopImageBaseUrls";

describe("shopImageBaseUrls", () => {
  it("reprend chaque boutique que le registre déclare, et elles seules", () => {
    const declared = [
      ...PRESTASHOP_RETAILER_CONFIGS.map((config) => config.baseUrl),
      ...SHOPIFY_RETAILER_CONFIGS.map((config) => config.baseUrl),
      ...PROVIDERS.flatMap((provider) =>
        provider.scrapeCatalogImageBaseUrl
          ? [provider.scrapeCatalogImageBaseUrl]
          : [],
      ),
    ];
    expect([...SHOP_IMAGE_BASE_URLS].sort()).toEqual([...declared].sort());
  });

  it("ne contient que des origines https sans chemin", () => {
    for (const baseUrl of SHOP_IMAGE_BASE_URLS) {
      const url = new URL(baseUrl);
      expect(url.protocol, baseUrl).toBe("https:");
      expect(url.origin, baseUrl).toBe(baseUrl);
    }
  });
});
