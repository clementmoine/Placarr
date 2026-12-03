import type { BarcodeMetadataHit } from "@/core/identify/lookup/payload";
import { normalizeProductBarcode } from "@/core/identify/normalize";
import { fetchTextWithFlareFallback } from "@/lib/http/scrapeFetch";

import {
  parseDvdfrBarcodeSearch,
  parseDvdfrProductPage,
  type DvdfrProduct,
} from "./parse";

export const DVD_FR_BASE_URL = "https://www.dvdfr.com";

function isDvdfrProductUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      url.hostname === "www.dvdfr.com" &&
      /^\/dvd\/\d{13}-[^/]+\/?$/.test(url.pathname)
    );
  } catch {
    return false;
  }
}

export async function fetchDvdfrProduct(
  productUrl: string,
  barcode: string,
  signal?: AbortSignal,
): Promise<DvdfrProduct | null> {
  const cleanedBarcode = normalizeProductBarcode(barcode);
  if (!cleanedBarcode || !isDvdfrProductUrl(productUrl)) return null;

  const html = await fetchTextWithFlareFallback(productUrl, {
    signal,
    timeout: 12_000,
  });
  return html ? parseDvdfrProductPage(html, cleanedBarcode) : null;
}

export async function fetchDvdfrByBarcode(
  barcode: string,
  signal?: AbortSignal,
): Promise<DvdfrProduct | null> {
  const cleanedBarcode = normalizeProductBarcode(barcode);
  if (!cleanedBarcode || cleanedBarcode.length !== 13) return null;

  const searchUrl = new URL("/listeliv.php", DVD_FR_BASE_URL);
  searchUrl.search = new URLSearchParams({
    mots_recherche: cleanedBarcode,
    base: "dvd",
  }).toString();
  const searchHtml = await fetchTextWithFlareFallback(searchUrl.toString(), {
    signal,
    timeout: 12_000,
  });
  if (!searchHtml) return null;

  const hit = parseDvdfrBarcodeSearch(searchHtml, cleanedBarcode);
  if (!hit) return null;

  const product = await fetchDvdfrProduct(
    hit.productUrl,
    cleanedBarcode,
    signal,
  );
  if (!product) return null;
  return {
    ...product,
    ...(hit.mediaFormat ? { mediaFormat: hit.mediaFormat } : {}),
  };
}

export function dvdfrBarcodeLookupTasks(
  type: string,
  barcode: string,
): Record<string, Promise<unknown>> {
  if (type !== "movies" && type !== "generic") {
    return {};
  }
  return {
    dvdfr: fetchDvdfrByBarcode(barcode).then(
      (product): BarcodeMetadataHit | null =>
        product
          ? {
              title: product.title,
              imageUrl: product.imageUrl,
              productUrl: product.productUrl,
              mediaFormat: product.mediaFormat,
              ageRating: product.ageRating,
              aliases: product.originalTitle
                ? [product.originalTitle]
                : undefined,
            }
          : null,
    ),
  };
}
