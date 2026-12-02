/**
 * Une page HTML d'un site (fiche, listing, catalogue) : un seul endroit qui la
 * télécharge. En-têtes navigateur, 200 seulement en direct (ou repli
 * anti-bot FlareSolverr/Byparr), corps décodé en UTF-8, page vide ou trop
 * courte = `null` (vide honnête), annulation propagée, autre erreur = `null`.
 */
import { isAbortError } from "@/lib/http/abort";
import { responseBodyText } from "@/lib/http/bodyText";
import { httpGet } from "@/lib/http/httpClient";
import {
  fetchGetWithFlareFallback,
  scrapeAccessBlocked,
} from "@/lib/http/scrapeFetch";
import { SAFARI_USER_AGENT } from "@/lib/http/userAgents";

export const HTML_ACCEPT = "text/html,application/xhtml+xml";

export type HtmlPageOptions = {
  referer?: string;
  acceptLanguage?: string;
  /** En-têtes complets : remplacent User-Agent / Accept par défaut. */
  headers?: Readonly<Record<string, string>>;
  timeoutMs?: number;
  /** En dessous (caractères), c'est une page d'erreur — rejetée. */
  minLength?: number;
  maxRedirects?: number;
  signal?: AbortSignal;
  /** Repli anti-bot (challenge solver) quand l'accès direct est bloqué. */
  flare?: boolean;
  flareMaxTimeoutMs?: number;
};

export type HtmlDocument = { html: string; finalUrl: string };

function requestHeaders(opts: HtmlPageOptions): Record<string, string> {
  return {
    ...(opts.headers ?? {
      "User-Agent": SAFARI_USER_AGENT,
      Accept: HTML_ACCEPT,
    }),
    ...(opts.referer ? { Referer: opts.referer } : {}),
    ...(opts.acceptLanguage ? { "Accept-Language": opts.acceptLanguage } : {}),
  };
}

async function fetchRaw(
  url: string,
  opts: HtmlPageOptions,
): Promise<{ body: unknown; finalUrl: string } | null> {
  const common = {
    headers: requestHeaders(opts),
    timeout: opts.timeoutMs ?? 40_000,
    ...(opts.maxRedirects != null ? { maxRedirects: opts.maxRedirects } : {}),
    ...(opts.signal ? { signal: opts.signal } : {}),
  };
  if (opts.flare) {
    const res = await fetchGetWithFlareFallback(url, {
      ...common,
      responseType: "text",
      transformResponse: [(data: unknown) => data],
      validateStatus: () => true,
      ...(opts.flareMaxTimeoutMs != null
        ? { flareMaxTimeoutMs: opts.flareMaxTimeoutMs }
        : {}),
    });
    if (res.status >= 400 || scrapeAccessBlocked(res.status, res.data)) {
      return null;
    }
    return { body: res.data, finalUrl: res.responseUrl || url };
  }
  const res = await httpGet(url, {
    ...common,
    responseType: "text",
    validateStatus: (status: number) => status === 200,
  });
  return { body: res.data, finalUrl: url };
}

/** Page HTML et URL finale (après redirections), ou `null`. */
export async function fetchHtmlDocument(
  url: string,
  opts: HtmlPageOptions = {},
): Promise<HtmlDocument | null> {
  try {
    const raw = await fetchRaw(url, opts);
    if (!raw) return null;
    const html = responseBodyText(raw.body);
    if (!html.trim() || html.length < (opts.minLength ?? 1)) return null;
    return { html, finalUrl: raw.finalUrl };
  } catch (error) {
    if (isAbortError(error)) throw error;
    return null;
  }
}

/** Page HTML, ou `null` (absente, bloquée, vide, trop courte, erreur). */
export async function fetchHtmlPage(
  url: string,
  opts: HtmlPageOptions = {},
): Promise<string | null> {
  return (await fetchHtmlDocument(url, opts))?.html ?? null;
}
