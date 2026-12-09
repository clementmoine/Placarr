/**
 * Collection d'une boutique Shopify lue par son flux public
 * `/collections/<handle>/products.json` : la seule lecture de ce flux du
 * dépôt (moissons TCG comprises).
 */
import { httpGet } from "@/lib/http/httpClient";
import { SAFARI_USER_AGENT } from "@/lib/http/userAgents";

/** Taille de page maximale du flux Shopify. */
const SHOPIFY_COLLECTION_PAGE_SIZE = 250;

/** Garde-fou : au-delà, la collection boucle ou n'est pas une collection. */
const SHOPIFY_COLLECTION_MAX_PAGES = 20;

/** Produit tel que le renvoie le flux `products.json` d'une collection. */
export type ShopifyCollectionProduct = {
  handle: string;
  title: string;
  body_html?: string | null;
  images?: { src: string; position?: number }[];
};

/**
 * Tous les produits d'une collection, page par page. `collectionJsonUrl` =
 * `…/collections/<handle>/products.json?limit=250`.
 */
export async function fetchShopifyCollectionProducts(
  collectionJsonUrl: string,
): Promise<ShopifyCollectionProduct[]> {
  const products: ShopifyCollectionProduct[] = [];
  for (let page = 1; page <= SHOPIFY_COLLECTION_MAX_PAGES; page += 1) {
    const res = await httpGet<{ products?: ShopifyCollectionProduct[] }>(
      `${collectionJsonUrl}&page=${page}`,
      {
        headers: {
          "User-Agent": SAFARI_USER_AGENT,
          Accept: "application/json",
        },
        timeout: 40_000,
        validateStatus: (status) => status === 200,
      },
    );
    const batch = res.data?.products ?? [];
    products.push(...batch);
    if (batch.length < SHOPIFY_COLLECTION_PAGE_SIZE) break;
  }
  return products;
}
