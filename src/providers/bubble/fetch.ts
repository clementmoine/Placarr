import {
  barcodesEquivalent,
  normalizeProductBarcode,
} from "@/core/identify/normalize";
import {
  normalizeVolumeNumber,
  stripVolumeMarkersFromTitle,
  volumeNumberFromTitle,
} from "@/core/enrich/titles/volumeNumber";
import { metadataTitleSimilarity } from "@/core/enrich/titleMatching";
import { acceptRetailerCatalogCandidate } from "@/core/commerce/retailer/metadataLookup";
import { fetchHtmlDocument } from "@/lib/http/htmlPage";
import { isAbortError } from "@/lib/http/abort";
import { httpGet } from "@/lib/http/httpClient";
import { parseEuroPriceCents } from "@/lib/money/parsePrice";
import {
  firstSchemaStringValue,
  schemaNames,
  schemaNumber,
  schemaOfType,
} from "@/providers/shared/jsonLdHtml";
import {
  algoliaIndexNamed,
  createAlgoliaConfigSource,
  searchAlgoliaIndex,
} from "@/providers/shared/algolia";
import { browserHeaders } from "@/lib/http/userAgents";

export const BUBBLE_BASE_URL = "https://www.bubblebd.com";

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
  /** Note moyenne des lecteurs Bubble (sur 5), donnée par la recherche. */
  ratingValue?: number;
  ratingCount?: number;
};

/** Hit de l'index Algolia `Albums` (ce qui sert à choisir puis ouvrir la fiche). */
export type BubbleAlbumSearchHit = {
  objectId: string;
  permalink: string;
  eans: string | string[];
  defaultSellingPrintObjectId: string;
  serieTitle?: string;
  tome?: number;
  title?: string;
  note?: number;
  numberOfNotes?: number;
};

const BUBBLE_CONFIG_SCRIPT_RE =
  /["'](\/assets\/bubble-config-[A-Za-z0-9_-]+\.js)["']/;

/**
 * La config client que Bubble publie : chaque page précharge
 * `/assets/bubble-config-<hash>.js`, qui porte le bloc `algolia:{…}`.
 */
async function discoverBubbleClientConfig(opts: {
  signal?: AbortSignal;
}): Promise<string | null> {
  const home = await fetchHtmlDocument(`${BUBBLE_BASE_URL}/`, {
    headers: browserHeaders("html"),
    flare: true,
    signal: opts.signal,
  });
  const scriptPath = home?.html.match(BUBBLE_CONFIG_SCRIPT_RE)?.[1];
  if (!scriptPath) return null;
  try {
    const response = await httpGet<string>(`${BUBBLE_BASE_URL}${scriptPath}`, {
      headers: { ...browserHeaders("html"), Accept: "*/*" },
      responseType: "text",
      hostProfile: "scrape",
      signal: opts.signal,
      validateStatus: (status) => status === 200,
    });
    return String(response.data ?? "") || null;
  } catch (error) {
    if (isAbortError(error)) throw error;
    return null;
  }
}

const bubbleSearchConfig = createAlgoliaConfigSource(
  discoverBubbleClientConfig,
);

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

function bubbleAlbumSearchHits(hits: unknown[]): BubbleAlbumSearchHit[] {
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
    const text = (value: unknown) =>
      typeof value === "string" && value.trim() ? value.trim() : undefined;
    const count = (value: unknown) =>
      typeof value === "number" && Number.isFinite(value) ? value : undefined;
    return [
      {
        objectId: hit.objectId,
        permalink: hit.permalink,
        eans,
        defaultSellingPrintObjectId: hit.defaultSellingPrintObjectId,
        serieTitle: text(hit.serieTitle),
        tome: count(hit.tome),
        title: text(hit.title),
        note: count(hit.note),
        numberOfNotes: count(hit.numberOfNotes),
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
    headers: browserHeaders("html"),
    flare: true,
    signal: opts.signal,
  });
  if (!page) return null;
  const finalUrl = page.finalUrl || url;
  if (!albumIdFromUrl(finalUrl)) return null;
  return parseBubbleAlbumPage(page.html, finalUrl);
}

/** Titre complet d'un hit, comme la fiche l'écrit (« Série tome 14 - Titre »). */
export function bubbleSearchHitTitle(hit: BubbleAlbumSearchHit): string {
  const series = hit.serieTitle ?? "";
  const volume = hit.tome != null ? ` tome ${hit.tome}` : "";
  const title =
    hit.title && hit.title !== series
      ? `${series ? " - " : ""}${hit.title}`
      : "";
  return `${series}${volume}${title}`.trim();
}

/** Hits Algolia de l'index des albums pour un EAN ou un titre. */
export async function searchBubbleAlbums(
  query: string,
  opts: { signal?: AbortSignal } = {},
): Promise<BubbleAlbumSearchHit[]> {
  const cleaned = query.trim();
  if (!cleaned) return [];
  return searchAlgoliaIndex(bubbleSearchConfig, {
    pickIndex: (config) => algoliaIndexNamed(config, /^albums/i),
    params: { query: cleaned, hitsPerPage: HITS_PER_QUERY },
    select: bubbleAlbumSearchHits,
    signal: opts.signal,
  });
}

const HITS_PER_QUERY = 10;
/** Fiches ouvertes au plus par requête (une par hit retenu). */
const MAX_PAGES_PER_QUERY = 3;

function hitCarriesBarcode(hit: BubbleAlbumSearchHit, barcode: string) {
  return searchHitEans(hit.eans).some((ean) =>
    barcodesEquivalent(ean, barcode),
  );
}

/** Fiche d'un hit, avec la note que seule la recherche donne. */
async function openSearchHit(
  hit: BubbleAlbumSearchHit,
  opts: { signal?: AbortSignal },
): Promise<BubbleAlbum | null> {
  const productUrl = productUrlFromSearchHit(hit);
  if (!productUrl) return null;
  const album = await fetchBubbleAlbum(productUrl, opts);
  if (!album) return null;
  return {
    ...album,
    ...(hit.note != null && hit.note > 0 ? { ratingValue: hit.note } : {}),
    ...(hit.numberOfNotes != null ? { ratingCount: hit.numberOfNotes } : {}),
  };
}

export async function fetchBubbleAlbumByBarcode(
  value: string,
  opts: { signal?: AbortSignal } = {},
): Promise<BubbleAlbum | null> {
  const barcode = normalizeProductBarcode(value);
  if (!barcode) return null;
  return resolveBubbleAlbum({ barcode, signal: opts.signal });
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
 * Fiche Bubble d'un album, trouvée par la recherche Algolia du site : l'EAN
 * d'abord, puis les titres. Avec un code-barres, le hit puis la fiche doivent
 * porter cet EAN ; sans, le titre du hit puis celui de la fiche passent le
 * filtre commun des catalogues marchands.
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

  const titles = (
    input.lookupQueries?.length ? input.lookupQueries : [input.name ?? ""]
  )
    .map((query) => query.trim())
    .filter(Boolean);
  const queries = Array.from(
    new Set([...(barcode ? [barcode] : []), ...titles]),
  );

  const opened = new Set<string>();
  for (const query of queries) {
    const hits =
      query === barcode
        ? (await searchBubbleAlbums(query, input)).filter((hit) =>
            hitCarriesBarcode(hit, barcode),
          )
        : rankTitleHits(
            query,
            String(input.name || query),
            await searchBubbleAlbums(query, input),
          ).filter((hit) => !barcode || hitCarriesBarcode(hit, barcode));

    for (const hit of hits
      .filter((candidate) => !opened.has(candidate.objectId))
      .slice(0, MAX_PAGES_PER_QUERY)) {
      opened.add(hit.objectId);
      const album = await openSearchHit(hit, input);
      if (!confirms(album)) continue;
      if (query !== barcode && !albumAnswersTitle(album, query, input.name)) {
        continue;
      }
      return album;
    }
  }
  return null;
}

/** Ressemblance minimale entre la série demandée et celle du hit. */
const SERIES_MIN_SIMILARITY = 0.85;

/**
 * Hits qui répondent à un titre, meilleur d'abord. Un titre avec un tome
 * (« Blacksad tome 7 ») se juge sur les champs structurés de Bubble : même
 * tome, série ressemblante. Sans tome, le titre complet du hit passe le
 * filtre commun des catalogues marchands.
 */
function rankTitleHits(
  query: string,
  requestedName: string,
  hits: BubbleAlbumSearchHit[],
): BubbleAlbumSearchHit[] {
  const volume = volumeNumberFromTitle(query);
  if (!volume) {
    return hits.filter((hit) =>
      acceptRetailerCatalogCandidate({
        requestedName,
        searchQuery: query,
        catalogTitle: bubbleSearchHitTitle(hit),
      }),
    );
  }

  const series = stripVolumeMarkersFromTitle(query);
  return hits
    .flatMap((hit) => {
      if (hit.tome == null || !hit.serieTitle) return [];
      if (normalizeVolumeNumber(String(hit.tome)) !== volume) return [];
      const score = metadataTitleSimilarity(series, hit.serieTitle);
      return score >= SERIES_MIN_SIMILARITY ? [{ hit, score }] : [];
    })
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.hit);
}

/** La fiche ouverte confirme : même tome, ou titre accepté sans tome. */
function albumAnswersTitle(
  album: BubbleAlbum,
  query: string,
  name?: string | null,
): boolean {
  const volume = volumeNumberFromTitle(query);
  if (volume) return album.issueNumber === volume;
  return acceptRetailerCatalogCandidate({
    requestedName: String(name || query),
    searchQuery: query,
    catalogTitle: album.title,
  });
}
