import { collectObjectMappingSignals } from "@/lib/dev/scrapeMappingSignals";
import {
  captionedAttributeValue,
  createBookshopStorefront,
  type BookshopProduct,
} from "@/providers/shared/bookshopStorefront";

import { furetSearchEvidence } from "./durableEvidence";

export type FuretProduct = BookshopProduct;

const storefront = createBookshopStorefront({
  logScope: "Furet",
  baseUrl: "https://www.furet.com",
  search: { path: "/rechercher/result", param: "q" },
  // Gabarit ePagine depuis fin 2026 : `/livre/<EAN>-<titre-auteurs>/` (les
  // anciennes URL `/livres/…-<EAN>.html` y redirigent).
  productPath: /^\/livre\/(\d{13})-[^/]+\/?$/,
  // Vignette et titre de chaque carte ; les liens « format – prix » d'une
  // carte mènent aussi à d'autres éditions.
  searchLinks: "#liste_livres .zone_image a, #liste_livres .livre_titre a",
  titleSuffix: "Furet du Nord",
  titleSelector: "h1.titre",
  // Le JSON-LD joint les auteurs en un nom (« Fabcaro, Didier Conrad »).
  authorSelector: "h2.livre_auteur a",
  coverImageBase: "https://images.epagine.fr/",
  evidence: furetSearchEvidence,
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
