import {
  barcodesEquivalent,
  normalizeProductBarcode,
} from "@/core/identify/normalize";
import { normalizeVolumeNumber } from "@/core/enrich/titles/volumeNumber";
import { acceptRetailerCatalogCandidate } from "@/core/commerce/retailer/metadataLookup";
import { fetchHtmlDocument } from "@/lib/http/htmlPage";
import { fetchPostTextWithFlareFallback } from "@/lib/http/scrapeFetch";
import { parseEuroPriceCents } from "@/lib/money/parsePrice";
import {
  BROWSER_HTML_HEADERS,
  firstSchemaStringValue,
  schemaNames,
  schemaNumber,
  schemaOfType,
} from "@/providers/shared/jsonLdHtml";

import {
  BUBBLE_BASE_URL,
  BUBBLE_REQUEST_INTERVAL_MS,
  loadBubbleAlbumIndex,
} from "./albumIndex";

export type BubbleAlbum = {
  /** Dernier segment de l'URL de la fiche. */
  id: string;
  productUrl: string;
  title: string;
  barcode?: string;
  seriesName?: string;
  issueNumber?: string;
  publisher?: string;
  authors: string[];
  pageCount?: number;
  /** ISO `YYYY-MM-DD` (parutions à venir comprises). */
  releaseDate?: string;
  coverUrl?: string;
  /** Prix neuf de l'offre Bubble, en centimes d'euro. */
  priceCents?: number;
  /** Nom court schema.org (`InStock`, `BackOrder`, `OutOfStock`…). */
  availability?: string;
};

type BubbleAlbumSearchHit = {
  objectId: string;
  permalink: string;
  eans: string | string[];
  defaultSellingPrintObjectId: string;
};

const BUBBLE_ALGOLIA_APP_ID = "6A891Z72ZD";
// Public browser search credential from Bubble's published client config.
const BUBBLE_ALGOLIA_SEARCH_KEY = "7b4e51bd140b7d73c3241e3a00984f5b";
const BUBBLE_ALGOLIA_INDEX = "Albums";

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function albumIdFromUrl(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    if (parsed.origin !== BUBBLE_BASE_URL) return undefined;
    return parsed.pathname.match(
      /\/album\/[A-Za-z0-9]+\/([A-Za-z0-9]+)\/?$/,
    )?.[1];
  } catch {
    return undefined;
  }
}

function searchHitEans(raw: string | string[]): string[] {
  const values = Array.isArray(raw) ? raw : raw.split(";");
  return values
    .map((value) => normalizeProductBarcode(value))
    .filter((value): value is string => value !== null);
}

function bubbleAlbumSearchHits(text: string): BubbleAlbumSearchHit[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return [];
  }
  const hits = record(parsed)?.hits;
  if (!Array.isArray(hits)) return [];

  return hits.flatMap((value) => {
    const hit = record(value);
    const eans =
      typeof hit?.eans === "string"
        ? hit.eans
        : Array.isArray(hit?.eans)
          ? hit.eans.filter((ean): ean is string => typeof ean === "string")
          : null;
    if (
      !hit ||
      typeof hit.objectId !== "string" ||
      typeof hit.permalink !== "string" ||
      eans === null ||
      typeof hit.defaultSellingPrintObjectId !== "string"
    ) {
      return [];
    }
    return [
      {
        objectId: hit.objectId,
        permalink: hit.permalink,
        eans,
        defaultSellingPrintObjectId: hit.defaultSellingPrintObjectId,
      },
    ];
  });
}

function productUrlFromSearchHit(hit: BubbleAlbumSearchHit): string | null {
  if (
    !/^[a-z0-9-]+$/i.test(hit.permalink) ||
    !/^[A-Za-z0-9]+$/.test(hit.objectId) ||
    !/^[A-Za-z0-9]+$/.test(hit.defaultSellingPrintObjectId)
  ) {
    return null;
  }
  return `${BUBBLE_BASE_URL}/${hit.permalink}/album/${hit.objectId}/${hit.defaultSellingPrintObjectId}`;
}

/**
 * Fiche album : nœud JSON-LD `["Product","Book"]`. La qualité du champ
 * `description` varie selon les fiches ; il n'est pas repris pour l'instant.
 */
export function parseBubbleAlbumPage(
  html: string,
  productUrl: string,
): BubbleAlbum | null {
  const id = albumIdFromUrl(productUrl);
  const schema = schemaOfType(html, ["book"]);
  const title = firstSchemaStringValue(schema?.name);
  if (!id || !schema || !title) return null;

  const offer = record(
    Array.isArray(schema.offers) ? schema.offers[0] : schema.offers,
  );
  const series = record(schema.isPartOf);
  const position = schemaNumber(schema.position);
  const pageCount = schemaNumber(schema.numberOfPages);
  const releaseDate = firstSchemaStringValue(schema.datePublished)?.match(
    /^\d{4}-\d{2}-\d{2}/,
  )?.[0];

  return {
    id,
    productUrl,
    title,
    barcode:
      normalizeProductBarcode(
        firstSchemaStringValue(schema.gtin13) ??
          firstSchemaStringValue(schema.isbn) ??
          firstSchemaStringValue(schema.sku),
      ) ?? undefined,
    seriesName: firstSchemaStringValue(series?.name),
    issueNumber:
      position != null ? normalizeVolumeNumber(String(position)) : undefined,
    publisher: schemaNames(schema.publisher)[0],
    authors: schemaNames(schema.author),
    pageCount: pageCount && pageCount > 0 ? pageCount : undefined,
    releaseDate,
    coverUrl: firstSchemaStringValue(schema.image),
    priceCents:
      offer && firstSchemaStringValue(offer.priceCurrency) === "EUR"
        ? parseEuroPriceCents(offer.price)
        : undefined,
    availability: firstSchemaStringValue(offer?.availability)?.replace(
      /^https?:\/\/schema\.org\//i,
      "",
    ),
  };
}

export async function fetchBubbleAlbum(
  url: string,
  opts: { signal?: AbortSignal } = {},
): Promise<BubbleAlbum | null> {
  if (!albumIdFromUrl(url)) return null;
  const page = await fetchHtmlDocument(url, {
    headers: BROWSER_HTML_HEADERS,
    flare: true,
    signal: opts.signal,
  });
  if (!page) return null;
  const finalUrl = page.finalUrl || url;
  if (!albumIdFromUrl(finalUrl)) return null;
  return parseBubbleAlbumPage(page.html, finalUrl);
}

export async function fetchBubbleAlbumByBarcode(
  value: string,
  opts: { signal?: AbortSignal } = {},
): Promise<BubbleAlbum | null> {
  const barcode = normalizeProductBarcode(value);
  if (!barcode) return null;

  const response = await fetchPostTextWithFlareFallback(
    `https://${BUBBLE_ALGOLIA_APP_ID}-dsn.algolia.net/1/indexes/${BUBBLE_ALGOLIA_INDEX}/query`,
    JSON.stringify({ query: barcode, hitsPerPage: 10 }),
    {
      headers: {
        "content-type": "application/json",
        "x-algolia-application-id": BUBBLE_ALGOLIA_APP_ID,
        "x-algolia-api-key": BUBBLE_ALGOLIA_SEARCH_KEY,
      },
      minIntervalMs: BUBBLE_REQUEST_INTERVAL_MS,
      timeout: 12_000,
      flareMaxTimeoutMs: 20_000,
      signal: opts.signal,
    },
  );
  if (!response) return null;

  for (const hit of bubbleAlbumSearchHits(response)) {
    if (
      !searchHitEans(hit.eans).some((ean) => barcodesEquivalent(ean, barcode))
    ) {
      continue;
    }
    const productUrl = productUrlFromSearchHit(hit);
    if (!productUrl) continue;

    const album = await fetchBubbleAlbum(productUrl, opts);
    if (album?.barcode && barcodesEquivalent(album.barcode, barcode)) {
      return album;
    }
  }
  return null;
}

export type BubbleResolveInput = {
  name?: string | null;
  barcode?: string | null;
  lookupQueries?: string[];
  /** Fiche déjà rattachée à l'objet (URL épinglée ou enregistrée). */
  pinnedUrl?: string | null;
  signal?: AbortSignal;
};

/**
 * La recherche EAN publique mène directement à la fiche. La recherche par
 * titre utilise l'index local des sitemaps. Dans les deux cas, la fiche
 * confirme l'EAN ; sans code-barres, le titre passe le filtre commun.
 */
export async function resolveBubbleAlbum(
  input: BubbleResolveInput,
): Promise<BubbleAlbum | null> {
  const barcode = normalizeProductBarcode(input.barcode);
  const confirms = (album: BubbleAlbum | null): album is BubbleAlbum =>
    Boolean(
      album &&
      (!barcode ||
        (album.barcode && barcodesEquivalent(album.barcode, barcode))),
    );

  if (input.pinnedUrl) {
    const pinned = await fetchBubbleAlbum(input.pinnedUrl, input);
    if (confirms(pinned)) return pinned;
  }

  if (barcode) {
    const byBarcode = await fetchBubbleAlbumByBarcode(barcode, input);
    if (confirms(byBarcode)) return byBarcode;
  }

  const queries = Array.from(
    new Set(
      (input.lookupQueries?.length ? input.lookupQueries : [input.name ?? ""])
        .map((query) => query.trim())
        .filter(Boolean),
    ),
  );
  if (queries.length === 0) return null;

  const index = loadBubbleAlbumIndex();
  if (!index) return null;

  const tried = new Set<string>();
  for (const query of queries) {
    for (const albumPath of index.find(query)) {
      if (tried.has(albumPath)) continue;
      tried.add(albumPath);
      const album = await fetchBubbleAlbum(
        `${BUBBLE_BASE_URL}${albumPath}`,
        input,
      );
      if (!confirms(album)) continue;
      if (
        !barcode &&
        !acceptRetailerCatalogCandidate({
          requestedName: String(input.name || query),
          searchQuery: query,
          catalogTitle: album.title,
        })
      ) {
        continue;
      }
      return album;
    }
  }
  return null;
}
