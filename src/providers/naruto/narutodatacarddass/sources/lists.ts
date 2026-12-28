/** Faces Data Carddass relues par la Sync : TV Tokyo et Chitoroshop. */
import { load } from "cheerio";

import { httpGet } from "@/lib/http/httpClient";
import { SAFARI_USER_AGENT } from "@/lib/http/userAgents";
import {
  fetchShopifyCollectionProducts,
  type ShopifyCollectionProduct,
} from "@/providers/shopify/collection";
import {
  defineSyncedLists,
  mergeListRows,
  syncedList,
} from "@/providers/shared/syncedLists";

import {
  buildChitoroshopLedger,
  CHITOROSHOP_COLLECTION,
  type ChitoroshopLedger,
} from "../harvest";
import { NARUTO_DATA_CARDDASS_PACK_ID } from "../pack";
import type { TvTokyoFaceRow } from "./faces";

const TV_TOKYO_BASE = "https://www.tv-tokyo.co.jp/anime/naruto2002/goods/";
const TV_TOKYO_PAGES = [
  "dcard_00.html",
  "dcard_01.html",
  "dcard_02.html",
  "dcard_03.html",
] as const;

export type TvTokyoLedger = {
  source: string;
  observed: string;
  ingest: string;
  base: string;
  faces: TvTokyoFaceRow[];
};

/** Une case = l'image, puis la technique et le nom (« - » = sans technique). */
export function parseTvTokyoPage(html: string, page: string): TvTokyoFaceRow[] {
  const $ = load(html);
  const rows: TvTokyoFaceRow[] = [];
  $('img[src*="cardimg/dcd/"]').each((_, node) => {
    const src = $(node).attr("src")!;
    const printed = /\/(dnp?-\d+t?)\.gif$/i.exec(src)?.[1]?.toUpperCase();
    const [skill, name] = $(node)
      .closest("td")
      .find('td[class^="size"]')
      .toArray()
      .map((cell) => $(cell).text().replace(/\s+/g, "").trim());
    if (!printed || !name) return;
    rows.push({
      printed,
      name,
      skill: skill && skill !== "-" ? skill : null,
      page,
      url: new URL(src, TV_TOKYO_BASE).href,
      ingest: true,
    });
  });
  return rows;
}

async function readTvTokyoPage(url: string): Promise<string> {
  const { data } = await httpGet<ArrayBuffer>(url, {
    headers: { "User-Agent": SAFARI_USER_AGENT },
    responseType: "arraybuffer",
    timeout: 40_000,
    validateStatus: (status) => status === 200,
  });
  return new TextDecoder("shift_jis").decode(data);
}

export async function refreshTvTokyo(
  previous: TvTokyoLedger | null,
  read: (url: string) => Promise<string> = readTvTokyoPage,
): Promise<TvTokyoLedger | null> {
  // Une carte rééditée paraît sur deux pages : la plus récente l'emporte.
  const fresh = new Map<string, TvTokyoFaceRow>();
  for (const page of TV_TOKYO_PAGES) {
    for (const row of parseTvTokyoPage(
      await read(TV_TOKYO_BASE + page),
      page,
    )) {
      fresh.set(row.printed, row);
    }
  }
  if (fresh.size === 0) return null;
  return {
    source:
      "tv-tokyo.co.jp — Naruto Data Carddass arcade cards (dcard_00.html to dcard_03.html)",
    observed: new Date().toISOString().slice(0, 10),
    ingest: "faces",
    base: TV_TOKYO_BASE,
    faces: mergeListRows(
      previous?.faces,
      keepDecision(previous?.faces, [...fresh.values()]),
      (row) => row.printed,
    ),
  };
}

/** Une face écartée à la main (`ingest: false`) le reste après relecture. */
function keepDecision<Row extends { printed: string; ingest?: boolean }>(
  known: readonly Row[] | undefined,
  fresh: readonly Row[],
): Row[] {
  const refused = new Set(
    known?.filter((row) => row.ingest === false).map((row) => row.printed),
  );
  return fresh.map((row) =>
    refused.has(row.printed) ? { ...row, ingest: false } : row,
  );
}

export async function refreshChitoroshop(
  previous: ChitoroshopLedger | null,
  read: () => Promise<readonly ShopifyCollectionProduct[]> = () =>
    fetchShopifyCollectionProducts(CHITOROSHOP_COLLECTION),
): Promise<ChitoroshopLedger | null> {
  const next = buildChitoroshopLedger(await read());
  if (next.faces.length === 0) return null;
  const faces = mergeListRows(
    previous?.faces,
    keepDecision(previous?.faces, next.faces),
    (row) => row.printed,
  );
  return { ...next, listed: faces.length, faces };
}

export const dataCarddassFaceLists = defineSyncedLists(
  NARUTO_DATA_CARDDASS_PACK_ID,
  [
    syncedList<TvTokyoLedger>({
      file: "tvtokyo.json",
      label: "TV Tokyo — cartes Data Carddass",
      url: `${TV_TOKYO_BASE}dcard_00.html`,
      refresh: (previous) => refreshTvTokyo(previous),
    }),
    syncedList<ChitoroshopLedger>({
      file: "chitoroshop.json",
      label: "Chitoroshop — Data Carddass",
      url: "https://chitoroshop.com/collections/naruto-tcg-cartes-a-lunite-japonaises-naruto",
      refresh: (previous) => refreshChitoroshop(previous),
    }),
  ],
);
