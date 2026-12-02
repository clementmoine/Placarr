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

/**
 * Un nom de fichier ne dit quelque chose du produit que s'il contient des mots.
 * Un identifiant (`r2_c3f338dd-5f21-…`, `41Yior2iEaL._QL100_`), une empreinte
 * ou un numéro ne se compare pas au titre : jeté à tort, il emportait des
 * images honnêtes. Un mot n'est fait que de lettres (trois au moins).
 */
function slugCarriesWords(slug: string): boolean {
  return slug
    .split(/[\s.]+/)
    .some(
      (token) => /^[\p{L}'’]{3,}$/u.test(token) && !/^[a-f0-9]+$/i.test(token),
    );
}

/** Rejette une jaquette dont le nom de fichier désigne un autre produit. */
export function isRetailerCoverUrlAlignedWithTitle(
  coverUrl: string,
  catalogTitle: string,
): boolean {
  // Image servie par un script (`…/media.php?id=…&media=…`) : le nom de
  // fichier est celui du script, l'identité du produit est dans la requête.
  // Rien à comparer au titre.
  if (servedByScript(coverUrl)) return true;

  const slug = coverSlugFromUrl(coverUrl);
  if (!slug || slug.length < 4 || !slugCarriesWords(slug)) return true;

  return retailerCatalogSharesRequestedIdentity(catalogTitle, slug);
}
