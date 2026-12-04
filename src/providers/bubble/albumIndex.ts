/**
 * Index local des fiches album Bubble, tiré des sitemaps publics.
 *
 * La recherche par titre utilise un index local : la Sync catalogue lit
 * `/sitemaps/sitemap.xml` puis chaque `sitemap-albums-N.xml` (~141 000 fiches)
 * et garde les chemins sous `data/bubble/sources/`. Le slug d'une fiche porte
 * la série, le tome et le titre (`complot-a-versailles-tome-14-la-mauresse-de-moret`) :
 * c'est ce texte qu'on rapproche d'un titre. La recherche EAN passe par
 * l'index Algolia public du navigateur, puis l'ISBN/GTIN de la fiche confirme
 * le résultat.
 */
import { statSync } from "node:fs";

import { readJsonFileIfExists, writeJsonFile } from "@/lib/fs/jsonFile";
import { httpGet } from "@/lib/http/httpClient";
import {
  packSyncedSourcePath,
  resolvePackSyncedSourcePath,
} from "@/lib/packPaths";
import { searchableText } from "@/lib/text/fold";
import {
  normalizeVolumeNumber,
  stripVolumeMarkersFromTitle,
  volumeNumberFromTitle,
} from "@/core/enrich/titles/volumeNumber";
import { indexFileCatalogStatus } from "@/providers/shared/catalogCorpus";
import { BROWSER_HTML_HEADERS } from "@/providers/shared/jsonLdHtml";

import type { ProviderCatalogHooks } from "@/types/providerModule";

export const BUBBLE_BASE_URL = "https://www.bubblebd.com";
export const BUBBLE_DATA_PACK = "bubble";
const SITEMAP_INDEX_URL = `${BUBBLE_BASE_URL}/sitemaps/sitemap.xml`;
const INDEX_FILE = "bubble-albums.json";
const INDEX_VERSION = 1;
/** `robots.txt` : `Crawl-delay: 2`. */
export const BUBBLE_REQUEST_INTERVAL_MS = 2_000;

/** Part d'un titre (pondérée par la rareté des mots) que le slug doit couvrir. */
const MIN_COVERAGE = 0.75;
const MAX_CANDIDATES = 3;
/** Mots les plus rares du titre qui ouvrent les candidats. */
const SEED_TOKENS = 2;

type BubbleAlbumIndexFile = {
  version: number;
  syncedAt: string;
  source: string;
  albums: string[];
};

const ALBUM_PATH_RE = /^\/([a-z0-9-]+)\/album\/[A-Za-z0-9]+\/[A-Za-z0-9]+$/;

export function parseBubbleSitemapIndex(xml: string): string[] {
  return Array.from(
    xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi),
    (match) => match[1],
  ).filter((url) => /\/sitemaps\/sitemap-albums-\d+\.xml$/i.test(url));
}

/** Chemins `/slug/album/<id>/<id>` des fiches du sitemap (hôte Bubble seul). */
export function parseBubbleAlbumSitemap(xml: string): string[] {
  const paths: string[] = [];
  for (const match of xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)) {
    let url: URL;
    try {
      url = new URL(match[1]);
    } catch {
      continue;
    }
    if (url.origin !== BUBBLE_BASE_URL) continue;
    if (ALBUM_PATH_RE.test(url.pathname)) paths.push(url.pathname);
  }
  return paths;
}

/**
 * Texte du slug d'une fiche. Un one-shot répète sa série
 * (`sabca-sabca`) : on n'en garde qu'une moitié.
 */
export function bubbleAlbumSlugTitle(albumPath: string): string {
  const slug = albumPath.match(ALBUM_PATH_RE)?.[1] ?? "";
  const words = slug.split("-").filter(Boolean);
  const half = words.length / 2;
  if (
    words.length > 0 &&
    Number.isInteger(half) &&
    words.slice(0, half).join("-") === words.slice(half).join("-")
  ) {
    return words.slice(0, half).join(" ");
  }
  return words.join(" ");
}

const SLUG_VOLUME_RE = /\btome (\d+[a-z]*)\b/;

function slugVolume(slugTitle: string): string | null {
  const raw = slugTitle.match(SLUG_VOLUME_RE)?.[1];
  return raw ? normalizeVolumeNumber(raw) : null;
}

function tokensOf(text: string): string[] {
  return Array.from(new Set(searchableText(text).split(" ").filter(Boolean)));
}

export type BubbleAlbumIndex = {
  size: number;
  /** Chemins des fiches dont le slug couvre ce titre, meilleur d'abord. */
  find: (title: string) => string[];
};

export function buildBubbleAlbumIndex(paths: string[]): BubbleAlbumIndex {
  const volumes: (string | null)[] = [];
  const tokens: string[][] = [];
  const postings = new Map<string, number[]>();

  paths.forEach((albumPath, row) => {
    const text = bubbleAlbumSlugTitle(albumPath);
    volumes.push(slugVolume(text));
    const words = tokensOf(text.replace(SLUG_VOLUME_RE, " "));
    tokens.push(words);
    for (const word of words) {
      const list = postings.get(word);
      if (list) list.push(row);
      else postings.set(word, [row]);
    }
  });

  const total = paths.length;
  const weight = (word: string) =>
    Math.log((total + 1) / ((postings.get(word)?.length ?? 0) + 0.5));

  function find(title: string): string[] {
    const volume = volumeNumberFromTitle(title);
    const queryWords = tokensOf(stripVolumeMarkersFromTitle(title));
    if (queryWords.length === 0) return [];
    const queryWeight = queryWords.reduce((sum, w) => sum + weight(w), 0);

    const seeds = queryWords
      .filter((word) => postings.has(word))
      .sort((a, b) => postings.get(a)!.length - postings.get(b)!.length)
      .slice(0, SEED_TOKENS);
    const rows = new Set(seeds.flatMap((word) => postings.get(word)!));

    const ranked: { row: number; coverage: number; precision: number }[] = [];
    for (const row of rows) {
      // Un autre tome de la série n'est jamais ce livre.
      if ((volumes[row] ?? null) !== (volume ?? null)) continue;
      const own = new Set(tokens[row]);
      const shared = queryWords
        .filter((word) => own.has(word))
        .reduce((sum, w) => sum + weight(w), 0);
      const coverage = shared / queryWeight;
      if (coverage < MIN_COVERAGE) continue;
      const ownWeight = tokens[row].reduce((sum, w) => sum + weight(w), 0);
      ranked.push({ row, coverage, precision: shared / (ownWeight || 1) });
    }

    return ranked
      .sort((a, b) => b.coverage - a.coverage || b.precision - a.precision)
      .slice(0, MAX_CANDIDATES)
      .map((entry) => paths[entry.row]);
  }

  return { size: total, find };
}

function indexReadPath(): string {
  return resolvePackSyncedSourcePath(BUBBLE_DATA_PACK, INDEX_FILE);
}

let cached: { file: string; mtimeMs: number; index: BubbleAlbumIndex } | null =
  null;

/** Index synchronisé, ou `null` tant que la Sync catalogue ne l'a pas posé. */
export function loadBubbleAlbumIndex(): BubbleAlbumIndex | null {
  const file = indexReadPath();
  let mtimeMs: number;
  try {
    mtimeMs = statSync(file).mtimeMs;
  } catch {
    return null;
  }
  if (cached?.file === file && cached.mtimeMs === mtimeMs) return cached.index;

  const data = readJsonFileIfExists<BubbleAlbumIndexFile>(file);
  if (data?.version !== INDEX_VERSION || !Array.isArray(data.albums)) {
    return null;
  }
  const index = buildBubbleAlbumIndex(data.albums);
  cached = { file, mtimeMs, index };
  return index;
}

async function fetchSitemapXml(
  url: string,
  signal?: AbortSignal,
): Promise<string> {
  const response = await httpGet<string>(url, {
    headers: { ...BROWSER_HTML_HEADERS, Accept: "application/xml,text/xml" },
    responseType: "text",
    timeout: 60_000,
    noDedup: true,
    hostProfile: "scrape",
    minIntervalMs: BUBBLE_REQUEST_INTERVAL_MS,
    signal,
    validateStatus: (status) => status === 200,
  });
  return String(response.data ?? "");
}

/**
 * Relit tous les sitemaps albums. Un sitemap en échec fait échouer la Sync :
 * l'index précédent reste en place plutôt qu'un index amputé.
 */
export async function refreshBubbleAlbumIndex(
  opts: { signal?: AbortSignal } = {},
): Promise<void> {
  const sitemapUrls = parseBubbleSitemapIndex(
    await fetchSitemapXml(SITEMAP_INDEX_URL, opts.signal),
  );
  if (sitemapUrls.length === 0) {
    throw new Error("Bubble: aucun sitemap albums dans l'index");
  }

  const albums = new Set<string>();
  for (const url of sitemapUrls) {
    for (const albumPath of parseBubbleAlbumSitemap(
      await fetchSitemapXml(url, opts.signal),
    )) {
      albums.add(albumPath);
    }
  }
  if (albums.size === 0) throw new Error("Bubble: sitemaps albums vides");

  const file: BubbleAlbumIndexFile = {
    version: INDEX_VERSION,
    syncedAt: new Date().toISOString(),
    source: SITEMAP_INDEX_URL,
    albums: Array.from(albums),
  };
  writeJsonFile(packSyncedSourcePath(BUBBLE_DATA_PACK, INDEX_FILE), file);
}

export const bubbleCatalog: ProviderCatalogHooks = {
  dataPack: BUBBLE_DATA_PACK,
  status: () => indexFileCatalogStatus(indexReadPath()),
  refresh: (opts) => refreshBubbleAlbumIndex({ signal: opts?.signal }),
};
