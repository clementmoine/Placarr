import * as cheerio from "cheerio";

import { isAbortError } from "@/lib/http/abort";
import { httpGet, httpPost } from "@/lib/http/httpClient";
import { elementLine } from "@/providers/shared/jsonLdHtml";

export const GAMESDATABASE_URL = "https://www.gamesdatabase.org";
export const GAMESDATABASE_INTERVAL_MS = 1_100;

const httpOptions = {
  hostProfile: "scrape",
  minIntervalMs: GAMESDATABASE_INTERVAL_MS,
  headers: { Accept: "text/html,application/xhtml+xml" },
} as const;

export function siteUrl(value: string | undefined): URL | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value, GAMESDATABASE_URL);
    if (url.origin === GAMESDATABASE_URL && !url.username && !url.password) {
      return url;
    }
  } catch {
    return undefined;
  }
}

export type SearchCandidate = {
  title: string;
  platform: string;
  event: string;
};

export function parseSearchPage(html: string) {
  const $ = cheerio.load(html);
  const candidates: SearchCandidate[] = $("td.gd-list-col-name")
    .toArray()
    .flatMap((cell) => {
      const nameCell = $(cell);
      const platformCell = nameCell.nextAll("td.gd-list-col-system").first();
      const title = elementLine(nameCell);
      const platform = elementLine(platformCell);
      // Le lien de sélection est un postback ASP.NET (`href` ou `onclick`).
      const event = nameCell
        .find("[href], [onclick]")
        .toArray()
        .map(
          (el) => `${$(el).attr("href") ?? ""} ${$(el).attr("onclick") ?? ""}`,
        )
        .join(" ")
        .match(/__doPostBack\('GridView1','(GAME\$\d+)'\)/)?.[1];
      return title && platform && event ? [{ title, platform, event }] : [];
    });

  const form = new URLSearchParams();
  $('input[type="hidden"][name^="__"]').each((_, input) => {
    form.set($(input).attr("name")!, $(input).attr("value") ?? "");
  });

  return { candidates, form };
}

export async function fetchGamePage(
  name: string,
  select: (candidates: SearchCandidate[]) => string | undefined,
) {
  const searchUrl = new URL("/list.aspx", GAMESDATABASE_URL);
  searchUrl.search = new URLSearchParams({
    in: "1",
    searchtype: "1",
    searchtext: name.replace(/[‘’]/g, "'").slice(0, 50),
  }).toString();

  try {
    const search = await httpGet<string>(searchUrl.href, {
      ...httpOptions,
      cacheTtlMs: 30 * 60 * 1000,
      maxRedirects: 0,
      validateStatus: (status) =>
        status === 200 || status === 302 || status === 303,
    });
    let location = search.headers.location;
    if (search.status === 200) {
      const { candidates, form } = parseSearchPage(search.data);
      const event = select(candidates);
      if (!event || !form.has("__VIEWSTATE")) return null;

      // Multiple results use an ASP.NET postback. A single result redirects
      // from the search GET directly to the game page.
      form.set("__EVENTTARGET", "GridView1");
      form.set("__EVENTARGUMENT", event);
      const redirect = await httpPost(searchUrl.href, form.toString(), {
        ...httpOptions,
        headers: {
          ...httpOptions.headers,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        maxRedirects: 0,
        validateStatus: (status) => status === 302 || status === 303,
      });
      location = redirect.headers.location;
    }
    const url = siteUrl(location);
    if (!url || !/^\/game\/[^/]+\/[^/]+$/i.test(url.pathname)) return null;

    const page = await httpGet<string>(url.href, {
      ...httpOptions,
      cacheTtlMs: 24 * 60 * 60 * 1000,
    });
    return { html: page.data, url };
  } catch (error) {
    if (isAbortError(error)) throw error;
    return null;
  }
}
