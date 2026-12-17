import sharp from "sharp";

import { htmlToLine } from "@/lib/text/html";
import { textMatchKey } from "@/lib/text/fold";
import { httpGet } from "@/lib/http/httpClient";
import type { ShelfArtSuggestion } from "@/types/providerModule";

import {
  WIKIDATA_API,
  WIKIDATA_USER_AGENT,
  type WikidataEntity,
} from "./resolver";

const COMMONS_API = "https://commons.wikimedia.org/w/api.php";
/** Hôtes d'images de Commons : page (`Special:FilePath`), originaux, vignettes. */
export const COMMONS_IMAGE_HOSTS = [
  "commons.wikimedia.org",
  "upload.wikimedia.org",
  "thumb.wikimedia.org",
] as const;
/** Fichiers de Commons, originaux et vignettes ; la source limite le débit. */
export const COMMONS_SHELF_ART_ORIGINS = [
  "https://upload.wikimedia.org/wikipedia/commons/",
  "https://thumb.wikimedia.org/wikipedia/commons/",
].map((prefix) => ({ prefix, minIntervalMs: 500 }));
const MAX_SEARCH_HITS = 20;
const MAX_LOGOS = 12;

type WikidataSearchHit = {
  id: string;
  label: string;
  description?: string;
  match?: { text?: string };
};

type CommonsMetadata = { value?: string };

type CommonsImageInfo = {
  url?: string;
  thumburl?: string;
  width?: number;
  height?: number;
  thumbwidth?: number;
  thumbheight?: number;
  descriptionurl?: string;
  extmetadata?: Record<string, CommonsMetadata>;
};

type CommonsPage = {
  title?: string;
  imageinfo?: CommonsImageInfo[];
};

function isExactSearchHit(query: string, hit: WikidataSearchHit): boolean {
  const key = textMatchKey(query);
  return (
    textMatchKey(hit.label) === key ||
    (hit.match?.text !== undefined && textMatchKey(hit.match.text) === key)
  );
}

function permitsReuse(shortName: string): boolean {
  const normalized = shortName.toLowerCase().replace(/[-_]/g, " ");
  if (
    /\b(nc|nd)\b|non commercial|noncommercial|no derivatives/.test(normalized)
  ) {
    return false;
  }
  return (
    /public domain|\bcc\s*0\b|creative commons attribution/.test(normalized) ||
    /\bcc\s*by(?:\s*sa)?(?:\s*\d|\b)/.test(normalized)
  );
}

function safeHttpsUrl(
  value: string | undefined,
  hostname: string | readonly string[],
): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    const hostnames = typeof hostname === "string" ? [hostname] : hostname;
    return url.protocol === "https:" && hostnames.includes(url.hostname)
      ? value
      : null;
  } catch {
    return null;
  }
}

function pageTitleKey(title: string | undefined): string {
  return textMatchKey((title ?? "").replace(/^File:/i, ""));
}

function imageMetadataText(
  metadata: Record<string, CommonsMetadata> | undefined,
  key: string,
): string | undefined {
  const value = metadata?.[key]?.value;
  if (!value) return undefined;
  return htmlToLine(value).trim() || undefined;
}

async function imageHasTransparency(url: string, signal?: AbortSignal) {
  const response = await httpGet<ArrayBuffer>(url, {
    responseType: "arraybuffer",
    timeout: 10000,
    maxContentLength: 3 * 1024 * 1024,
    cacheTtlMs: 7 * 24 * 60 * 60 * 1000,
    signal,
  });
  return !(await sharp(Buffer.from(response.data)).stats()).isOpaque;
}

export async function fetchWikidataShelfArt(
  shelfName: string,
  signal?: AbortSignal,
): Promise<ShelfArtSuggestion[]> {
  const query = shelfName.trim();
  if (!query) return [];

  const search = await httpGet<{ search?: WikidataSearchHit[] }>(WIKIDATA_API, {
    params: {
      action: "wbsearchentities",
      search: query,
      language: "fr",
      format: "json",
      limit: MAX_SEARCH_HITS,
      type: "item",
    },
    headers: { "User-Agent": WIKIDATA_USER_AGENT },
    timeout: 10000,
    cacheTtlMs: 15 * 60 * 1000,
    signal,
  });
  const hits = (search.data?.search ?? []).filter((hit) =>
    isExactSearchHit(query, hit),
  );
  if (hits.length === 0) return [];

  const entitiesResponse = await httpGet<{
    entities?: Record<string, WikidataEntity>;
  }>(WIKIDATA_API, {
    params: {
      action: "wbgetentities",
      ids: Array.from(new Set(hits.map((hit) => hit.id))).join("|"),
      props: "labels|descriptions|claims",
      languages: "fr|en",
      format: "json",
    },
    headers: { "User-Agent": WIKIDATA_USER_AGENT },
    timeout: 10000,
    cacheTtlMs: 24 * 60 * 60 * 1000,
    signal,
  });

  const files = hits.flatMap((hit) => {
    const entity = entitiesResponse.data?.entities?.[hit.id];
    const filenames = (entity?.claims?.P154 ?? [])
      .map((claim) => claim.mainsnak?.datavalue?.value)
      .filter((value): value is string => typeof value === "string");
    const label =
      entity?.labels?.fr?.value || entity?.labels?.en?.value || hit.label;
    const description =
      entity?.descriptions?.fr?.value || entity?.descriptions?.en?.value;
    return filenames.map((filename) => ({
      qid: hit.id,
      label: description ? `${label} — ${description}` : label,
      filename,
    }));
  });
  if (files.length === 0) return [];

  const commonsResponse = await httpGet<{
    query?: { pages?: Record<string, CommonsPage> | CommonsPage[] };
  }>(COMMONS_API, {
    params: {
      action: "query",
      titles: Array.from(
        new Set(files.map((file) => `File:${file.filename}`)),
      ).join("|"),
      prop: "imageinfo",
      iiprop: "url|size|extmetadata",
      iiurlwidth: 1200,
      format: "json",
    },
    headers: { "User-Agent": WIKIDATA_USER_AGENT },
    timeout: 10000,
    cacheTtlMs: 24 * 60 * 60 * 1000,
    signal,
  });
  const pages = Array.isArray(commonsResponse.data?.query?.pages)
    ? commonsResponse.data.query.pages
    : Object.values(commonsResponse.data?.query?.pages ?? {});
  const pageByFilename = new Map(
    pages.map((page) => [pageTitleKey(page.title), page]),
  );

  const suggestions: ShelfArtSuggestion[] = [];
  const seenUrls = new Set<string>();
  for (const file of files) {
    if (suggestions.length >= MAX_LOGOS) break;
    const image = pageByFilename.get(textMatchKey(file.filename))
      ?.imageinfo?.[0];
    const shortName = imageMetadataText(image?.extmetadata, "LicenseShortName");
    if (!shortName || !permitsReuse(shortName)) continue;

    const thumbnailUrl = safeHttpsUrl(image?.thumburl, [
      "upload.wikimedia.org",
      "thumb.wikimedia.org",
    ]);
    const sourceUrl = safeHttpsUrl(
      image?.descriptionurl,
      "commons.wikimedia.org",
    );
    if (!thumbnailUrl || !sourceUrl || seenUrls.has(thumbnailUrl)) continue;
    if (!(await imageHasTransparency(thumbnailUrl, signal))) continue;

    seenUrls.add(thumbnailUrl);
    const licenseUrl = safeHttpsUrl(
      imageMetadataText(image?.extmetadata, "LicenseUrl"),
      "creativecommons.org",
    );
    suggestions.push({
      url: thumbnailUrl,
      previewUrl: thumbnailUrl,
      label: file.label,
      kind: "logo",
      width: image?.thumbwidth ?? image?.width ?? null,
      height: image?.thumbheight ?? image?.height ?? null,
      tags: ["transparent"],
      provider: "wikidata",
      providerLabel: "Wikidata",
      sourceUrl,
      author: imageMetadataText(image?.extmetadata, "Artist") ?? null,
      credits: imageMetadataText(image?.extmetadata, "Credit") ?? null,
      originUrl: `https://www.wikidata.org/wiki/${file.qid}`,
      licenseName: shortName,
      licenseUrl,
    });
  }
  return suggestions;
}
