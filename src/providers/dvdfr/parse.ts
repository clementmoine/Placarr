import { load, type CheerioAPI } from "cheerio";

import { detectMediaFormat } from "@/core/identify/boardGameSignal";
import { normalizeProductBarcode } from "@/core/identify/normalize";
import { textMatchKey } from "@/lib/text/fold";
import {
  elementLine,
  firstSchemaStringValue,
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

type Row = ReturnType<CheerioAPI>;

/** Lignes de résultat : les `<li>` qui ne sont dans aucun autre `<li>`. */
function listItemRows($: CheerioAPI): Row[] {
  return $("li")
    .filter((_, element) => $(element).parents("li").length === 0)
    .toArray()
    .map((element) => $(element));
}

/** Image `#img<EAN>` d'une ligne de résultat. */
function editionImageUrl(row: Row, barcode: string): string | null {
  return dvdfrImageUrl(row.find(`img[id="img${barcode}"]`).first().attr("src"));
}

/** L'édition principale d'une ligne, quand c'est celle du code-barres. */
function mainEditionHit(
  $: CheerioAPI,
  row: Row,
  barcode: string,
): DvdfrSearchHit | null {
  const links = row
    .find("a[href]")
    .not(".otherEdition-line")
    .toArray()
    .map((anchor) => $(anchor));
  const productPath = links
    .map((anchor) => anchor.attr("href"))
    .find((href) => editionBarcode(href) === barcode);
  const productUrl = dvdfrProductUrl(productPath);
  if (!productUrl || !productPath) return null;

  const title = links
    .filter((anchor) => anchor.attr("href") === productPath)
    .map(elementLine)
    .find((text) => Boolean(text));
  if (!title) return null;

  const mediaFormat = elementLine(row.find(".item_format").first());
  return {
    title,
    barcode,
    productUrl,
    imageUrl: editionImageUrl(row, barcode),
    ...(mediaFormat ? { mediaFormat } : {}),
  };
}

export function parseDvdfrBarcodeSearch(
  html: string,
  barcode: string,
): DvdfrSearchHit | null {
  const expectedBarcode = normalizedBarcode(barcode);
  if (!expectedBarcode) return null;
  const $ = load(html);

  for (const row of listItemRows($)) {
    const mainHit = mainEditionHit($, row, expectedBarcode);
    if (mainHit) return mainHit;
    // Le carrousel des « autres éditions » d'un film (pages de recherche par
    // titre) : son format est le sien, pas celui de `.item_format`, et sa
    // ligne porte un prix, pas un titre.
    const other = filmEditions($, row).find(
      (edition) => edition.barcode === expectedBarcode,
    );
    const productUrl = dvdfrProductUrl(
      row
        .find(`a.otherEdition-line[href^="/dvd/${expectedBarcode}-"]`)
        .first()
        .attr("href"),
    );
    const title = elementLine(row.find("h2.livre_titre").first());
    if (!other || !productUrl || !title) continue;
    return {
      title,
      barcode: expectedBarcode,
      productUrl,
      imageUrl: other.imageUrl,
      ...(other.format ? { mediaFormat: other.format } : {}),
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
function filmEditions($: CheerioAPI, row: Row): DvdfrEdition[] {
  const editions: DvdfrEdition[] = [];
  const formatLink = row.find("span.item_format > a").first();
  const main = editionBarcode(formatLink.attr("href"));
  if (main) {
    const format = elementLine(formatLink);
    editions.push({
      barcode: main,
      ...(format ? { format } : {}),
      imageUrl: editionImageUrl(row, main),
    });
  }
  for (const element of row.find("a.otherEdition-line")) {
    const line = $(element);
    const barcode = editionBarcode(line.attr("href"));
    if (!barcode || editions.some((edition) => edition.barcode === barcode)) {
      continue;
    }
    const format = line
      .find("div.pull-left")
      .toArray()
      .map((cell) => (elementLine($(cell)) ?? "").replace(/\s*-\s*$/, ""))
      .find((text) => Boolean(text));
    editions.push({
      barcode,
      ...(format ? { format } : {}),
      imageUrl: dvdfrImageUrl(line.find("img").first().attr("src")),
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

  const $ = load(html);
  const films = listItemRows($).flatMap((row) => {
    const label = elementLine(row.find("h2.livre_titre").first()) ?? "";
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
    const edition = filmEditions($, film.row).find(
      (candidate) =>
        !wantedFormat ||
        (candidate.format != null &&
          detectMediaFormat([candidate.format]) === wantedFormat),
    );
    if (!edition) continue;
    const productUrl = dvdfrProductUrl(
      film.row.find(`[href^="/dvd/${edition.barcode}-"]`).first().attr("href"),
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

  const $ = load(html);
  const schema = schemaOfType($, ["product"]);
  if (!schema || normalizedBarcode(schema.gtin13) !== expectedBarcode) {
    return null;
  }

  const title = firstSchemaStringValue(schema.name);
  const productUrl = dvdfrProductUrl(
    firstSchemaStringValue(schema.url) ??
      $('link[rel="canonical"]').first().attr("href"),
  );
  const imageUrl = dvdfrImageUrl(firstSchemaStringValue(schema.image));
  if (!title || !productUrl) return null;

  const releaseDate = firstSchemaStringValue(schema.releaseDate);
  const validReleaseDate =
    releaseDate && /^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(releaseDate)
      ? releaseDate
      : undefined;
  const editionLabel = elementLine(
    $("ul.metaProductLight").first().find("li.hidden-xs").first(),
  );
  const description = firstSchemaStringValue(schema.description);
  const publisher = schemaNames(schema.publisher)[0];
  const originalTitle = elementLine($("h2.titre_vo").first());
  const ageRating = elementLine($("span.picto-age-texte").first());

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
