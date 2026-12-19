/**
 * Fetch one CCG Trader game (series + sets) from Directus (api2).
 */
import { httpGet } from "@/lib/http/httpClient";

import {
  CCGTRADER_GAME_FIELDS,
  CCGTRADER_ITEMS_BASE,
  CCGTRADER_SET_FIELDS,
  CCGTRADER_WWW_ORIGIN,
  ccgtraderGamePageUrl,
} from "./site";

export type CcgtraderSetRow = {
  id: number | string;
  name: string;
  urlTitle: string;
  releaseDate: string | null;
  /** Plus exposé par api2 (seuls les sets publiés sont lisibles) : `null`. */
  status: string | null;
  seriesName: string | null;
};

export type CcgtraderGame = {
  id: string;
  name: string;
  urlTitle: string;
  publisher: string | null;
  publicationDate: string | null;
  inPrint: boolean | null;
  website: string | null;
  description: string | null;
  pageUrl: string;
  series: { id: number | string; name: string; sort: number | null }[];
  sets: CcgtraderSetRow[];
};

type DirectusGame = {
  id?: string;
  name?: string;
  slug?: string;
  publisher?: string | null;
  publication_date?: string | null;
  in_print?: boolean | null;
  website?: string | null;
  description?: string | null;
};

type DirectusSeries = {
  id?: number | string;
  name?: string | null;
  sort?: number | null;
};

type DirectusSet = {
  id?: number | string;
  name?: string | null;
  slug?: string | null;
  release_date?: string | null;
  sort?: number | null;
  series_id?: DirectusSeries | null;
};

type DirectusList<T> = { data?: T[] | null };

const UA =
  "Mozilla/5.0 (compatible; Placarr/0.1; +https://github.com/) CcgtraderGame";

function itemsUrl(
  collection: string,
  filter: string,
  value: string,
  fields: readonly string[],
  limit: number,
): string {
  const key = `filter%5B${filter}%5D%5B_eq%5D`;
  return `${CCGTRADER_ITEMS_BASE}/${collection}?${key}=${encodeURIComponent(value)}&fields=${fields.join(",")}&limit=${limit}`;
}

export function ccgtraderGameApiUrl(urlTitle: string): string {
  return itemsUrl("game", "slug", urlTitle, CCGTRADER_GAME_FIELDS, 1);
}

export function ccgtraderSetsApiUrl(gameId: string): string {
  return itemsUrl("set", "game_id", gameId, CCGTRADER_SET_FIELDS, -1);
}

const bySort = (a: number | null, b: number | null) =>
  (a ?? Number.MAX_SAFE_INTEGER) - (b ?? Number.MAX_SAFE_INTEGER);

export function parseCcgtraderGame(
  raw: DirectusGame,
  rawSets: DirectusSet[],
  urlTitle: string,
): CcgtraderGame {
  const seriesById = new Map<string, CcgtraderGame["series"][number]>();
  const rows: {
    set: CcgtraderSetRow;
    seriesSort: number | null;
    sort: number | null;
  }[] = [];
  for (const set of rawSets) {
    const slug = String(set?.slug ?? "").trim();
    const name = String(set?.name ?? "").trim();
    if (!slug && !name) continue;
    const series = set.series_id;
    const seriesName = String(series?.name ?? "").trim() || null;
    const seriesSort = typeof series?.sort === "number" ? series.sort : null;
    if (series && (seriesName || series.id != null)) {
      const id = series.id ?? seriesName ?? "";
      if (!seriesById.has(String(id))) {
        seriesById.set(String(id), {
          id,
          name: seriesName ?? String(id),
          sort: seriesSort,
        });
      }
    }
    rows.push({
      set: {
        id: set.id ?? (slug || name),
        name: name || slug,
        urlTitle: slug || name,
        releaseDate: set.release_date ? String(set.release_date) : null,
        status: null,
        seriesName,
      },
      seriesSort,
      sort: typeof set.sort === "number" ? set.sort : null,
    });
  }
  rows.sort(
    (a, b) =>
      bySort(a.seriesSort, b.seriesSort) ||
      String(a.set.seriesName ?? "").localeCompare(
        String(b.set.seriesName ?? ""),
      ) ||
      bySort(a.sort, b.sort) ||
      String(a.set.releaseDate ?? "").localeCompare(
        String(b.set.releaseDate ?? ""),
      ) ||
      a.set.urlTitle.localeCompare(b.set.urlTitle),
  );
  const series = [...seriesById.values()].sort(
    (a, b) => bySort(a.sort, b.sort) || a.name.localeCompare(b.name),
  );
  const slug = String(raw.slug ?? urlTitle);
  return {
    id: String(raw.id ?? ""),
    name: String(raw.name ?? urlTitle),
    urlTitle: slug,
    publisher: raw.publisher ?? null,
    publicationDate: raw.publication_date ?? null,
    inPrint: raw.in_print ?? null,
    website: raw.website ?? null,
    description: raw.description ?? null,
    pageUrl: ccgtraderGamePageUrl(slug),
    series,
    sets: rows.map((row) => row.set),
  };
}

async function getItems<T>(url: string, signal?: AbortSignal): Promise<T[]> {
  const res = await httpGet<DirectusList<T>>(url, {
    signal,
    timeout: 45_000,
    responseType: "json",
    headers: {
      "User-Agent": UA,
      Accept: "application/json",
      Origin: CCGTRADER_WWW_ORIGIN,
      Referer: `${CCGTRADER_WWW_ORIGIN}/`,
    },
    validateStatus: (status) => status === 200,
  });
  return res.data?.data ?? [];
}

export async function fetchCcgtraderGame(opts: {
  urlTitle: string;
  signal?: AbortSignal;
}): Promise<CcgtraderGame> {
  const [row] = await getItems<DirectusGame>(
    ccgtraderGameApiUrl(opts.urlTitle),
    opts.signal,
  );
  if (!row?.id) {
    throw new Error(`ccgtrader game: empty for slug=${opts.urlTitle}`);
  }
  const sets = await getItems<DirectusSet>(
    ccgtraderSetsApiUrl(String(row.id)),
    opts.signal,
  );
  const game = parseCcgtraderGame(row, sets, opts.urlTitle);
  if (!game.sets.length) {
    throw new Error(
      `ccgtrader game: no sets for slug=${opts.urlTitle} (${game.name})`,
    );
  }
  return game;
}
