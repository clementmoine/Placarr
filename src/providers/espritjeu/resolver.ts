import {
  createRetailerCatalogueResolver,
  mapRetailerCatalogueProduct,
} from "@/core/commerce/retailer/catalogueResolver";
import {
  fetchEspritJeuProduct,
  searchEspritJeuHits,
  type EspritJeuProduct,
} from "./fetch";

const retailer = {
  id: "espritjeu",
  label: "Esprit Jeu",
  search: searchEspritJeuHits,
  fetchProduct: fetchEspritJeuProduct,
  useSearchResultTitle: true,
};

export function mapEspritJeuMetadata(product: EspritJeuProduct) {
  return mapRetailerCatalogueProduct(retailer, product);
}

export function createEspritJeuResolver() {
  return createRetailerCatalogueResolver(retailer);
}
