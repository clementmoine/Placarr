import { urlWithoutQuery as stripQuery } from "@/lib/url/query";
import { httpGet } from "@/lib/http/httpClient";
import { SAFARI_USER_AGENT } from "@/lib/http/userAgents";

/** Prefer shop-relative CDN host when Shopify returns the global CDN. */
export function normalizeChitoroshopImageUrl(src: string): string | null {
  const bare = stripQuery(src.trim());
  if (!bare) return null;
  try {
    const u = new URL(bare);
    if (
      u.hostname === "chitoroshop.com" ||
      u.hostname.endsWith(".chitoroshop.com")
    ) {
      const nested = u.pathname.match(
        /\/cdn\/shop\/files\/(?:\d+\/)+\d+\/files\/(.+)$/i,
      );
      if (nested) {
        return `https://chitoroshop.com/cdn/shop/files/${nested[1]!}`;
      }
      return bare;
    }
    const m = u.pathname.match(/\/(?:s\/)?files\/(?:\d+\/)+\d+\/files\/(.+)$/i);
    if (m) {
      return `https://chitoroshop.com/cdn/shop/files/${m[1]!}`;
    }
    const fileOnly = u.pathname.match(/\/files\/([^/]+)$/i);
    if (fileOnly) {
      return `https://chitoroshop.com/cdn/shop/files/${fileOnly[1]!}`;
    }
  } catch {
    return null;
  }
  return bare.startsWith("https://") ? bare : null;
}

/** Produit Shopify tel que le renvoie `/collections/<handle>/products.json`. */
export type ChitoroshopProduct = {
  handle: string;
  title: string;
  body_html?: string | null;
  images?: { src: string; position?: number }[];
};

/**
 * Tous les produits d'une collection Chitoroshop, page par page (250 max par
 * page Shopify). `collectionJsonUrl` = `…/products.json?limit=250`.
 */
export async function fetchChitoroshopCollectionProducts(
  collectionJsonUrl: string,
): Promise<ChitoroshopProduct[]> {
  const products: ChitoroshopProduct[] = [];
  for (let page = 1; page <= 20; page += 1) {
    const res = await httpGet<{ products?: ChitoroshopProduct[] }>(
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
    if (batch.length < 250) break;
  }
  return products;
}
