import { detectMediaFormat } from "@/core/identify/boardGameSignal";
import { normalizeProductBarcode } from "@/core/identify/normalize";
import { textMatchKey } from "@/lib/text/fold";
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
  /**
   * Libellé d'édition de la fiche, tel quel (« 4K Ultra HD + Blu-ray bonus -
   * Édition boîtier SteelBook® ») : composition et boîtier de cette édition.
   */
  editionLabel?: string;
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

/** Ce que la fiche cherchée doit respecter, en plus du titre. */
export type DvdfrTitleFilter = {
  /** Support voulu (« DVD », « Blu-ray »), comparé par `detectMediaFormat`. */
  format?: string | null;
  /** Année du film quand elle est connue : départage deux homonymes. */
  year?: number | null;
};

type DvdfrEdition = {
  barcode: string;
  format?: string;
  imageUrl: string | null;
};

function editionBarcode(href: string | undefined): string | null {
  const url = dvdfrProductUrl(href);
  return url
    ? (new URL(url).pathname.match(/^\/dvd\/(\d{13})-/)?.[1] ?? null)
    : null;
}

/**
 * Éditions d'un film dans un résultat de recherche : l'édition principale
 * (format dans `.item_format`, image `#img<EAN>`), puis les « autres
 * éditions » (`a.otherEdition-line`, format en tête de ligne).
 */
function filmEditions(row: string): DvdfrEdition[] {
  const editions: DvdfrEdition[] = [];
  const formatBlock = row.match(
    /<span\b[^>]*class=["'][^"']*\bitem_format\b[^"']*["'][^>]*>\s*(<a\b[^>]*>)([\s\S]*?)<\/a>/i,
  );
  const main = editionBarcode(
    formatBlock ? htmlAttribute(formatBlock[1], "href") : undefined,
  );
  if (main) {
    const imageTag = [...row.matchAll(/<img\b[^>]*>/gi)].find(
      (image) => htmlAttribute(image[0], "id") === `img${main}`,
    )?.[0];
    const format = cleanHtmlText(formatBlock?.[2] ?? "");
    editions.push({
      barcode: main,
      ...(format ? { format } : {}),
      imageUrl: dvdfrImageUrl(
        imageTag ? htmlAttribute(imageTag, "src") : undefined,
      ),
    });
  }
  for (const line of row.matchAll(
    /(<a\b[^>]*\botherEdition-line\b[^>]*>)([\s\S]*?)<\/a>/gi,
  )) {
    const barcode = editionBarcode(htmlAttribute(line[1], "href"));
    if (!barcode || editions.some((edition) => edition.barcode === barcode)) {
      continue;
    }
    const imageTag = line[2].match(/<img\b[^>]*>/i)?.[0];
    const format = [
      ...line[2].matchAll(
        /<div\b[^>]*class=["']pull-left["'][^>]*>([\s\S]*?)<\/div>/gi,
      ),
    ]
      .map((cell) => (cleanHtmlText(cell[1]) ?? "").replace(/\s*-\s*$/, ""))
      .find((text) => Boolean(text));
    editions.push({
      barcode,
      ...(format ? { format } : {}),
      imageUrl: dvdfrImageUrl(
        imageTag ? htmlAttribute(imageTag, "src") : undefined,
      ),
    });
  }
  return editions;
}

/**
 * Recherche par titre : le film dont le titre (sans l'année) est exactement
 * celui cherché, puis sa première édition au support demandé. Sans titre
 * exact ou sans édition de ce support, rien. L'édition retenue n'est qu'un
 * exemple du bon support, pas l'exemplaire de l'utilisateur.
 */
export function parseDvdfrTitleSearch(
  html: string,
  query: string,
  filter: DvdfrTitleFilter = {},
): DvdfrSearchHit | null {
  const wanted = textMatchKey(query);
  if (!wanted) return null;
  const wantedFormat = filter.format
    ? detectMediaFormat([filter.format])
    : null;

  const films = listItemRows(html).flatMap((row) => {
    const heading = row.match(
      /<h2\b[^>]*class=["'][^"']*\blivre_titre\b[^"']*["'][^>]*>([\s\S]*?)<\/h2>/i,
    )?.[1];
    const label = (heading && cleanHtmlText(heading)) || "";
    const year = label.match(/\((\d{4})\)\s*$/)?.[1];
    const title = label.replace(/\s*\(\d{4}\)\s*$/, "");
    if (!title || textMatchKey(title) !== wanted) return [];
    return [{ title, year: year ? Number(year) : null, row }];
  });
  const ordered = filter.year
    ? [
        ...films.filter((film) => film.year === filter.year),
        ...films.filter((film) => film.year !== filter.year),
      ]
    : films;

  for (const film of ordered) {
    const edition = filmEditions(film.row).find(
      (candidate) =>
        !wantedFormat ||
        (candidate.format != null &&
          detectMediaFormat([candidate.format]) === wantedFormat),
    );
    if (!edition) continue;
    const productUrl = dvdfrProductUrl(
      film.row.match(
        new RegExp(`href=["'](/dvd/${edition.barcode}-[^"']+)`),
      )?.[1],
    );
    if (!productUrl) continue;
    return {
      title: film.title,
      barcode: edition.barcode,
      productUrl,
      imageUrl: edition.imageUrl,
      ...(edition.format ? { mediaFormat: edition.format } : {}),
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
  const metaLight = html.match(
    /<ul\b[^>]*class=["'][^"']*\bmetaProductLight\b[^"']*["'][^>]*>([\s\S]*?)<\/ul>/i,
  )?.[1];
  const editionMatch = metaLight?.match(
    /<li\b[^>]*class=["'][^"']*\bhidden-xs\b[^"']*["'][^>]*>([\s\S]*?)<\/li>/i,
  );
  const editionLabel = editionMatch?.[1]
    ? cleanHtmlText(editionMatch[1])
    : undefined;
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
    ...(editionLabel ? { editionLabel } : {}),
  };
}
