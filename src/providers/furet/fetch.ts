import { collectObjectMappingSignals } from "@/lib/dev/scrapeMappingSignals";
import {
  captionedAttributeValue,
  createBookshopStorefront,
  type BookshopProduct,
} from "@/providers/shared/bookshopStorefront";

import {
  promoteFuretSearchEvidence,
  readFuretSearchEvidence,
} from "./durableEvidence";

export type FuretProduct = BookshopProduct;

const storefront = createBookshopStorefront({
  logScope: "Furet",
  baseUrl: "https://www.furet.com",
  search: { path: "/rechercher/result", param: "q" },
  productSections: ["livres"],
  editionSuffix: "[A-Z0-9]+",
  titleSuffix: "Furet du Nord",
  titleFallback: /class=["'][^"']*product-title[^"']*["'][^>]*>([^<]+)/i,
  coverImageBase: "https://products-images.di-static.com/image/",
  evidence: {
    read: readFuretSearchEvidence,
    promote: promoteFuretSearchEvidence,
  },
});

export const furetAttributeValue = captionedAttributeValue;
export const furetSearchUrl = storefront.searchUrl;
export const parseFuretSearchHits = storefront.parseSearchHits;
export const parseFuretProductPage = storefront.parseProductPage;
export const fetchFuretProduct = storefront.fetchProduct;
export const searchFuretHits = storefront.searchHits;
export const fetchFuretByBarcode = storefront.fetchByBarcode;
export const resolveFuretMetadata = storefront.resolveMetadata;

export async function collectFuretMappingRawKeys(
  barcode: string,
): Promise<string[]> {
  const hits = await searchFuretHits(barcode);
  const product = hits[0] ? await fetchFuretProduct(hits[0].productUrl) : null;
  return collectObjectMappingSignals({ hits: hits.slice(0, 3), product });
}
