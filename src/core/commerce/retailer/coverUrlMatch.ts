import { retailerCatalogSharesRequestedIdentity } from "@/core/commerce/retailer/titleMatch";

function coverSlugFromUrl(coverUrl: string): string {
  const pathname = coverUrl.split("?")[0]?.split("#")[0] ?? "";
  const filename = pathname.split("/").pop() ?? "";
  return decodeURIComponent(filename.replace(/\.[^.]+$/, ""))
    .replace(/[_-]+/g, " ")
    .replace(/\s+\d{6,}$/, "")
    .trim();
}

const IMAGE_FILE_EXTENSION = /\.(?:jpe?g|png|webp|gif|avif|bmp|svg|tiff?)$/i;

function servedByScript(coverUrl: string): boolean {
  const pathname = coverUrl.split("?")[0]?.split("#")[0] ?? "";
  const filename = pathname.split("/").pop() ?? "";
  const extension = /\.[a-z0-9]{2,5}$/i.exec(filename)?.[0];
  return Boolean(extension) && !IMAGE_FILE_EXTENSION.test(filename);
}

/** Rejects marketplace logos and cover filenames that belong to another product. */
export function isRetailerCoverUrlAlignedWithTitle(
  coverUrl: string,
  catalogTitle: string,
): boolean {
  const lowerUrl = coverUrl.toLowerCase();
  if (lowerUrl.includes("achatmoinscher.com/img/")) return false;

  // Content-addressed catalog CDNs (PriceCharting) put no product identity in
  // the path — hashing them against the title would drop every honest cover.
  if (/images\.pricecharting\.com/i.test(lowerUrl)) return true;

  // Image servie par un script (`…/media.php?id=…&media=…`) : le nom de
  // fichier est celui du script, l'identité du produit est dans la requête.
  // Rien à comparer au titre.
  if (servedByScript(coverUrl)) return true;

  const slug = coverSlugFromUrl(coverUrl);
  if (!slug || slug.length < 4) return true;
  if (/^[a-f0-9]{16,}$/i.test(slug.replace(/\s+/g, ""))) return true;

  return retailerCatalogSharesRequestedIdentity(catalogTitle, slug);
}
