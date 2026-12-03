import { normalizeProductBarcode } from "@/core/identify/normalize";
import {
  cleanHtmlText,
  firstSchemaStringValue,
  htmlAttribute,
  schemaNames,
  schemaOfType,
} from "@/providers/shared/jsonLdHtml";

const DVD_FR_BASE_URL = "https://www.dvdfr.com";
const DVD_FR_IMAGE_HOST = "images.epagine.fr";

export type DvdfrSearchHit = {
  title: string;
  barcode: string;
  productUrl: string;
  imageUrl: string | null;
  mediaFormat?: string;
};

export type DvdfrProduct = DvdfrSearchHit & {
  description?: string;
  releaseDate?: string;
  directors: string[];
  publisher?: string;
  originalTitle?: string;
  ageRating?: string;
};

function normalizedBarcode(value: unknown): string | null {
  return typeof value === "string" ? normalizeProductBarcode(value) : null;
}

function dvdfrProductUrl(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value, DVD_FR_BASE_URL);
    if (
      url.protocol !== "https:" ||
      url.hostname !== "www.dvdfr.com" ||
      !/^\/dvd\/\d{13}-[^/]+\/?$/.test(url.pathname)
    ) {
      return null;
    }
    return url.toString();
  } catch {
    return null;
  }
}

function dvdfrImageUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.hostname !== DVD_FR_IMAGE_HOST ||
      !/^\/[a-f0-9]{4}\/[a-f0-9]{32}_1(?:_v)?\.jpg$/i.test(url.pathname)
    ) {
      return null;
    }
    return url.toString();
  } catch {
    return null;
  }
}

function listItemRows(html: string): string[] {
  const rows: string[] = [];
  let depth = 0;
  let start = -1;

  for (const token of html.matchAll(/<\/?li\b[^>]*>/gi)) {
    const index = token.index ?? 0;
    if (token[0].startsWith("</")) {
      if (depth === 0) continue;
      depth--;
      if (depth === 0 && start >= 0) {
        rows.push(html.slice(start, index + token[0].length));
        start = -1;
      }
      continue;
    }

    if (depth === 0) start = index;
    depth++;
  }

  return rows;
}

export function parseDvdfrBarcodeSearch(
  html: string,
  barcode: string,
): DvdfrSearchHit | null {
  const expectedBarcode = normalizedBarcode(barcode);
  if (!expectedBarcode) return null;

  for (const row of listItemRows(html)) {
    const productPath = [...row.matchAll(/<a\b[^>]*>/gi)]
      .map((anchor) => htmlAttribute(anchor[0], "href"))
      .find((href) => {
        const url = dvdfrProductUrl(href);
        return (
          url != null &&
          new URL(url).pathname.match(/^\/dvd\/(\d{13})-/)?.[1] ===
            expectedBarcode
        );
      });
    const productUrl = dvdfrProductUrl(productPath);
    if (!productUrl || !productPath) continue;

    const title = [...row.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gi)]
      .filter(
        (anchor) =>
          htmlAttribute(anchor[0].match(/^<a\b[^>]*>/i)?.[0] ?? "", "href") ===
          productPath,
      )
      .map((anchor) => cleanHtmlText(anchor[1] ?? ""))
      .find((text) => Boolean(text));
    if (!title) continue;

    const imageTag = [...row.matchAll(/<img\b[^>]*>/gi)].find(
      (image) => htmlAttribute(image[0], "id") === `img${expectedBarcode}`,
    )?.[0];
    const imageUrl = dvdfrImageUrl(
      imageTag ? htmlAttribute(imageTag, "src") : undefined,
    );
    const formatTag = row.match(
      /<[^>]*class=["'][^"']*\bitem_format\b[^"']*["'][^>]*>([\s\S]*?)<\/[^>]+>/i,
    );
    const mediaFormat = formatTag?.[1]
      ? cleanHtmlText(formatTag[1])
      : undefined;

    return {
      title,
      barcode: expectedBarcode,
      productUrl,
      imageUrl,
      ...(mediaFormat ? { mediaFormat } : {}),
    };
  }

  return null;
}

export function parseDvdfrProductPage(
  html: string,
  barcode: string,
): DvdfrProduct | null {
  const expectedBarcode = normalizedBarcode(barcode);
  if (!expectedBarcode) return null;

  const schema = schemaOfType(html, ["product"]);
  if (!schema || normalizedBarcode(schema.gtin13) !== expectedBarcode) {
    return null;
  }

  const title = firstSchemaStringValue(schema.name);
  const canonicalTag = html.match(
    /<link\b(?=[^>]*\brel=["']canonical["'])[^>]*>/i,
  )?.[0];
  const productUrl = dvdfrProductUrl(
    firstSchemaStringValue(schema.url) ??
      (canonicalTag ? htmlAttribute(canonicalTag, "href") : undefined),
  );
  const imageUrl = dvdfrImageUrl(firstSchemaStringValue(schema.image));
  if (!title || !productUrl) return null;

  const releaseDate = firstSchemaStringValue(schema.releaseDate);
  const validReleaseDate =
    releaseDate && /^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(releaseDate)
      ? releaseDate
      : undefined;
  const originalTitleMatch = html.match(
    /<h2\b[^>]*class=["'][^"']*\btitre_vo\b[^"']*["'][^>]*>([\s\S]*?)<\/h2>/i,
  );
  const ageRatingMatch = html.match(
    /<span\b[^>]*class=["'][^"']*\bpicto-age-texte\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i,
  );
  const description = firstSchemaStringValue(schema.description);
  const publisher = schemaNames(schema.publisher)[0];
  const originalTitle = originalTitleMatch?.[1]
    ? cleanHtmlText(originalTitleMatch[1])
    : undefined;
  const ageRating = ageRatingMatch?.[1]
    ? cleanHtmlText(ageRatingMatch[1])
    : undefined;

  return {
    title,
    barcode: expectedBarcode,
    productUrl,
    imageUrl,
    directors: schemaNames(schema.director),
    ...(description ? { description } : {}),
    ...(validReleaseDate ? { releaseDate: validReleaseDate } : {}),
    ...(publisher ? { publisher } : {}),
    ...(originalTitle ? { originalTitle } : {}),
    ...(ageRating ? { ageRating } : {}),
  };
}
