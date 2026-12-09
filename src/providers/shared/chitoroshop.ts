import { urlWithoutQuery as stripQuery } from "@/lib/url/query";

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
