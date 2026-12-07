/**
 * Index des séries PokéCardex (zone FR) → `data/pokemon/sources/pokecardex-series-index.fr.json`.
 *
 * PokéCardex publie, dans le bloc SEO de ses pages (rendu serveur, lisible
 * sans JS), la liste des séries (`/series`) et, par série, chaque carte
 * « numéro imprimé + titre » dans l'ordre du site (`/series/AQ`). Le fichier
 * scan suit ce **rang**, pas le numéro : la carte 144/147 d'Aquapolis est
 * `AQ/FR/148.jpg` (vérifié sur `/carte/5791` le 2026-11-28, qui pointe ce
 * fichier). `/api/series` répond 403 : on ne le force pas.
 *
 * Cet index nourrit le crosswalk partagé (ADR-029) : le rattachement série ↔
 * set catalogue se fait par le contenu, plus par alias écrit à la main.
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { decode as decodeHTMLEntities } from "html-entities";

import { fetchTextWithFlareFallback } from "@/lib/http/scrapeFetch";
import { pokemonSyncedSourcePath } from "@/providers/pokemon/syncedSources";
import type {
  CrosswalkSourceCard,
  CrosswalkSourceSet,
} from "@/providers/shared/setCrosswalk/learnSetCrosswalk";
import { CHROME_USER_AGENT } from "@/lib/http/userAgents";
import { readJsonFile } from "@/lib/fs/jsonFile";

export const POKECARDEX_ORIGIN = "https://www.pokecardex.com";
export const POKECARDEX_SERIES_INDEX_URL = `${POKECARDEX_ORIGIN}/series`;
export const POKECARDEX_SERIES_INDEX_FILE = "pokecardex-series-index.fr.json";

/** Une série relue au-delà de cet âge (les séries en cours grossissent). */
const DEFAULT_MAX_AGE_DAYS = 30;

export type PokecardexSeriesListEntry = {
  code: string;
  name: string;
  /** Intitulé de rubrique du site (`Séries françaises – Promos`). */
  group: string | null;
  url: string;
};

export type PokecardexSeriesPage = {
  name: string | null;
  cards: CrosswalkSourceCard[];
};

export type PokecardexSeriesIndexEntry = {
  code: string;
  name: string | null;
  group: string | null;
  url: string;
  observedAt: string;
  cards: CrosswalkSourceCard[];
};

export type PokecardexSeriesIndex = {
  version: 1;
  source: "pokecardex";
  lang: "fr";
  indexUrl: string;
  observedAt: string;
  series: PokecardexSeriesIndexEntry[];
};

function text(raw: string): string {
  return decodeHTMLEntities(raw.replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

/** Bloc SEO rendu serveur (`<div class="seo-links">…`). */
function seoBlock(html: string): string {
  const start = html.indexOf('class="seo-links');
  return start < 0 ? "" : html.slice(start);
}

/** Séries de la zone FR : `/series/<CODE>` (les zones JP / CHN ont un préfixe). */
export function parsePokecardexSeriesList(
  html: string,
): PokecardexSeriesListEntry[] {
  const block = seoBlock(html);
  const out: PokecardexSeriesListEntry[] = [];
  const seen = new Set<string>();
  let group: string | null = null;
  const re = /<h2>([\s\S]*?)<\/h2>|<a href="([^"]+)">([\s\S]*?)<\/a>/g;
  for (const match of block.matchAll(re)) {
    if (match[1] !== undefined) {
      group = text(match[1]) || null;
      continue;
    }
    const url = decodeHTMLEntities(match[2] ?? "");
    const code =
      /^https:\/\/www\.pokecardex\.com\/series\/([A-Za-z0-9-]+)$/.exec(
        url,
      )?.[1];
    if (!code || seen.has(code)) continue;
    seen.add(code);
    out.push({ code, name: text(match[3] ?? ""), group, url });
  }
  return out;
}

/**
 * Cartes d'une série, dans l'ordre du site. `key` = rang 1-based, qui est le
 * nom du fichier scan (`sets/<CODE>/FR/<rang>.jpg`).
 */
export function parsePokecardexSeriesPage(html: string): PokecardexSeriesPage {
  const block = seoBlock(html);
  const name = /<h1>([\s\S]*?)<\/h1>/.exec(block)?.[1];
  const cards: CrosswalkSourceCard[] = [];
  for (const match of block.matchAll(/<a href="([^"]+)">([\s\S]*?)<\/a>/g)) {
    const url = decodeHTMLEntities(match[1] ?? "");
    if (!/\/carte\/\d+$/.test(url)) continue;
    const label = text(match[2] ?? "");
    const split = /^(\S+)\s+(.+)$/.exec(label);
    if (!split) continue;
    cards.push({
      number: split[1]!,
      title: split[2]!,
      key: String(cards.length + 1),
      url,
    });
  }
  return { name: name ? text(name) || null : null, cards };
}

/**
 * Lu là où il est écrit : la relecture incrémentale part de l'index qu'elle
 * va remplacer, jamais de la copie du dépôt (`pokemonSourcePath` y retombe
 * quand `PLACARR_DATA_DIR` pointe ailleurs).
 */
function indexPath(): string {
  return pokemonSyncedSourcePath(POKECARDEX_SERIES_INDEX_FILE);
}

export function readPokecardexSeriesIndex(): PokecardexSeriesIndex | null {
  const file = indexPath();
  if (!existsSync(file)) return null;
  try {
    const parsed = readJsonFile<PokecardexSeriesIndex>(file);
    return parsed?.version === 1 && Array.isArray(parsed.series)
      ? parsed
      : null;
  } catch {
    return null;
  }
}

function writeIndex(index: PokecardexSeriesIndex): string {
  const file = indexPath();
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(index, null, 1)}\n`);
  return file;
}

async function defaultFetchHtml(url: string): Promise<string | null> {
  return fetchTextWithFlareFallback(url, {
    headers: { "User-Agent": CHROME_USER_AGENT, Accept: "text/html" },
    timeout: 40_000,
  });
}

const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

export type PokecardexSeriesIndexRefresh = PokecardexSeriesIndex & {
  fetched: number;
  kept: number;
  failed: number;
  /** `/series` injoignable : index précédent rendu tel quel. */
  listUnavailable: boolean;
  file: string | null;
};

/**
 * Relit `/series`, puis chaque série nouvelle ou plus vieille que
 * `maxAgeDays`. Une page en échec garde sa version précédente.
 */
export async function refreshPokecardexSeriesIndex(
  opts: {
    fetchHtml?: (url: string) => Promise<string | null>;
    maxAgeDays?: number;
    delayMs?: number;
    now?: Date;
    force?: boolean;
    onProgress?: (message: string) => void;
  } = {},
): Promise<PokecardexSeriesIndexRefresh> {
  const fetchHtml = opts.fetchHtml ?? defaultFetchHtml;
  const now = opts.now ?? new Date();
  const maxAgeMs = (opts.maxAgeDays ?? DEFAULT_MAX_AGE_DAYS) * 86_400_000;
  const delayMs = opts.delayMs ?? 700;
  const previous = readPokecardexSeriesIndex();
  const previousByCode = new Map(
    (previous?.series ?? []).map((entry) => [entry.code, entry]),
  );

  const listHtml = await fetchHtml(POKECARDEX_SERIES_INDEX_URL);
  const listed = listHtml ? parsePokecardexSeriesList(listHtml) : [];
  if (listed.length === 0) {
    return {
      ...(previous ?? {
        version: 1,
        source: "pokecardex",
        lang: "fr",
        indexUrl: POKECARDEX_SERIES_INDEX_URL,
        observedAt: now.toISOString(),
        series: [],
      }),
      fetched: 0,
      kept: previous?.series.length ?? 0,
      failed: 0,
      listUnavailable: true,
      file: null,
    };
  }

  const series: PokecardexSeriesIndexEntry[] = [];
  let fetched = 0;
  let kept = 0;
  let failed = 0;
  for (const entry of listed) {
    const old = previousByCode.get(entry.code);
    const fresh =
      old &&
      old.cards.length > 0 &&
      now.getTime() - Date.parse(old.observedAt) < maxAgeMs;
    if (fresh && !opts.force) {
      series.push({ ...old, name: entry.name, group: entry.group });
      kept += 1;
      continue;
    }
    if (fetched + failed > 0 && delayMs > 0) await sleep(delayMs);
    const html = await fetchHtml(entry.url);
    const page = html ? parsePokecardexSeriesPage(html) : null;
    if (!page || page.cards.length === 0) {
      failed += 1;
      if (old) series.push(old);
      continue;
    }
    fetched += 1;
    series.push({
      code: entry.code,
      name: entry.name || page.name,
      group: entry.group,
      url: entry.url,
      observedAt: now.toISOString(),
      cards: page.cards,
    });
    opts.onProgress?.(`PokéCardex ${entry.code} : ${page.cards.length} cartes`);
  }

  const index: PokecardexSeriesIndex = {
    version: 1,
    source: "pokecardex",
    lang: "fr",
    indexUrl: POKECARDEX_SERIES_INDEX_URL,
    observedAt: now.toISOString(),
    series,
  };
  const file = writeIndex(index);
  return { ...index, fetched, kept, failed, listUnavailable: false, file };
}

/** Index PokéCardex → sets source du crosswalk partagé. */
export function pokecardexCrosswalkSourceSets(
  index: Pick<PokecardexSeriesIndex, "series"> & { observedAt?: string },
): CrosswalkSourceSet[] {
  return index.series.map((entry) => ({
    code: entry.code,
    name: entry.name,
    url: entry.url,
    cards: entry.cards,
  }));
}
