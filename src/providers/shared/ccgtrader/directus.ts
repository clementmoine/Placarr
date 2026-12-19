/**
 * Lecture publique de l'API Directus de CCG Trader (api2) : une collection,
 * un filtre d'égalité (chemin de relations compris), des champs choisis.
 */
import { httpGet } from "@/lib/http/httpClient";

import { CCGTRADER_ITEMS_BASE, CCGTRADER_WWW_ORIGIN } from "./site";

type DirectusList<T> = { data?: T[] | null };

const UA =
  "Mozilla/5.0 (compatible; Placarr/0.1; +https://github.com/) CcgtraderGame";

/** `filterPath` : `["slug"]` ou `["set_id", "series_id", "game_id", "slug"]`. */
export function ccgtraderItemsUrl(
  collection: string,
  filterPath: readonly string[],
  value: string,
  fields: readonly string[],
  limit: number,
): string {
  const key = [...filterPath, "_eq"].map((part) => `%5B${part}%5D`).join("");
  return `${CCGTRADER_ITEMS_BASE}/${collection}?filter${key}=${encodeURIComponent(value)}&fields=${fields.join(",")}&limit=${limit}`;
}

export async function fetchCcgtraderItems<T>(
  url: string,
  signal?: AbortSignal,
): Promise<T[]> {
  const res = await httpGet<DirectusList<T>>(url, {
    signal,
    timeout: 60_000,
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
