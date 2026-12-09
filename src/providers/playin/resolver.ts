import {
  createRetailerCatalogueResolver,
  mapRetailerCatalogueProduct,
} from "@/core/commerce/retailer/catalogueResolver";
import {
  fetchPlayInProduct,
  searchPlayInHits,
  playInProductSlug,
  type PlayInProduct,
} from "./fetch";

const retailer = {
  id: "playin",
  label: "Play-In",
  search: searchPlayInHits,
  fetchProduct: fetchPlayInProduct,
  listingLabel: playInProductSlug,
};

export function mapPlayInMetadata(product: PlayInProduct) {
  return mapRetailerCatalogueProduct(retailer, product);
}

export function createPlayInResolver() {
  return createRetailerCatalogueResolver(retailer);
}
