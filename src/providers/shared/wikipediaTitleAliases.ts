import { httpGet } from "@/lib/http/httpClient";
import { textMatchKey } from "@/lib/text/fold";
import { WIKIDATA_USER_AGENT } from "@/providers/shared/wikimediaUserAgent";

type WikipediaPage = {
  title: string;
  langlinks?: { title: string }[];
};

type WikipediaTitleAlias = { original: string; english: string };

async function resolveWikipediaTitleAlias(
  query: string,
  options: { signal?: AbortSignal; exact?: boolean },
): Promise<WikipediaTitleAlias | null> {
  const key = textMatchKey(query);
  if (!key.includes(" ")) return null;
  try {
    const { data } = await httpGet<{ query?: { pages: WikipediaPage[] } }>(
      "https://fr.wikipedia.org/w/api.php",
      {
        params: {
          action: "query",
          generator: "search",
          gsrsearch: key,
          gsrnamespace: 0,
          gsrlimit: 8,
          prop: "langlinks",
          lllang: "en",
          format: "json",
          formatversion: 2,
        },
        headers: { "User-Agent": WIKIDATA_USER_AGENT },
        signal: options.signal,
        timeout: 3500,
        retries: 0,
        challengeFallback: false,
        cacheTtlMs: 60 * 60 * 1000,
      },
    );
    const pages = data.query?.pages ?? [];
    const exact = pages.filter(({ title }) => textMatchKey(title) === key);
    const matches =
      exact.length || options.exact
        ? exact
        : pages.filter(({ title }) =>
            textMatchKey(title).startsWith(`${key} `),
          );
    if (matches.length !== 1) return null;
    const english = matches[0].langlinks?.[0]?.title;
    return english && textMatchKey(english) !== key
      ? { original: matches[0].title, english }
      : null;
  } catch {
    return null;
  }
}

export async function retryWithWikipediaTitleAlias<T>(
  query: string,
  initial: T,
  isMatch: (result: T) => boolean,
  lookup: (alias: WikipediaTitleAlias) => T | Promise<T>,
  options: { signal?: AbortSignal; exact?: boolean } = {},
): Promise<T> {
  if (isMatch(initial) || !query.trim()) return initial;
  const alias = await resolveWikipediaTitleAlias(query, options);
  return alias ? lookup(alias) : initial;
}
