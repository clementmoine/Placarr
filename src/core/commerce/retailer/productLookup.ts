import {
  barcodesEquivalent,
  normalizeProductBarcode,
} from "@/core/identify/normalize";
import {
  acceptRetailerCatalogCandidate,
  RETAILER_SEARCH_HIT_LIMIT_PER_QUERY,
} from "./metadataLookup";
import { retailerProductMatchesBarcode } from "./productUrl";

type RetailerProduct = {
  title: string;
  productUrl: string;
  barcode?: string | null;
};

type ProductRequestOptions = { signal?: AbortSignal };
type FetchProduct<Product extends RetailerProduct> = (
  url: string,
  options?: ProductRequestOptions,
) => Promise<Product | null>;

export async function resolveRetailerProduct<Product extends RetailerProduct>(
  input: {
    name?: string | null;
    barcode?: string | null;
    lookupQueries?: string[];
    signal?: AbortSignal;
  },
  {
    fetchByBarcode,
    searchHits,
    fetchProduct,
  }: {
    fetchByBarcode: (
      barcode: string,
      options?: ProductRequestOptions,
    ) => Promise<Product | null>;
    searchHits: (
      query: string,
      options?: ProductRequestOptions,
    ) => Promise<RetailerProduct[]>;
    fetchProduct: FetchProduct<Product>;
  },
): Promise<Product | null> {
  const barcode = normalizeProductBarcode(input.barcode);
  const options = { signal: input.signal };
  if (barcode) {
    const product = await fetchByBarcode(barcode, options);
    if (product) return product;
  }

  const name = input.name?.trim();
  const queries = input.lookupQueries?.length
    ? input.lookupQueries
    : [name ?? ""];
  for (const query of queries) {
    if (!query.trim()) continue;
    const matchInput = {
      requestedName: name || query,
      searchQuery: query,
      itemBarcode: barcode,
    };
    const hits = await searchHits(query, options);
    for (const hit of hits.slice(0, RETAILER_SEARCH_HIT_LIMIT_PER_QUERY)) {
      if (
        !acceptRetailerCatalogCandidate({
          ...matchInput,
          catalogTitle: hit.title,
          barcodeConfirmed: barcodesEquivalent(hit.barcode, barcode),
        })
      ) {
        continue;
      }

      const product = await fetchProduct(hit.productUrl, options);
      if (!product) continue;
      if (
        barcode
          ? retailerProductMatchesBarcode(product, barcode)
          : acceptRetailerCatalogCandidate({
              ...matchInput,
              catalogTitle: product.title,
            })
      ) {
        return product;
      }
    }
  }
  return null;
}

/** Recheck the fetched page because a stored product URL can redirect. */
export async function findPricedRetailerProductAtStoredUrls<
  Product extends RetailerProduct & { priceCents?: number | null },
>(
  urls: readonly string[],
  barcode: string,
  fetchProduct: FetchProduct<Product>,
  options: ProductRequestOptions = {},
): Promise<Product | null> {
  for (const productUrl of urls) {
    if (!retailerProductMatchesBarcode({ productUrl }, barcode)) continue;
    const product = await fetchProduct(productUrl, options);
    if (
      product?.priceCents &&
      retailerProductMatchesBarcode(product, barcode)
    ) {
      return product;
    }
  }
  return null;
}
