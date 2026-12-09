/**
 * Identités de navigateur pour les pages qui refusent un client non
 * navigateur. Un seul endroit pour toute l'app : une mise à jour de version
 * profite à tous les providers.
 */
export const SAFARI_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15";

export const CHROME_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36";

/** `Accept` d'une navigation vers une page HTML (Chrome). */
export const BROWSER_HTML_ACCEPT =
  "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8";

/** `Accept` d'un appel XHR qui attend du JSON. */
export const BROWSER_JSON_ACCEPT =
  "application/json, text/javascript, */*; q=0.01";

/** `Accept-Language` d'un navigateur réglé en français ou en anglais. */
export const BROWSER_ACCEPT_LANGUAGE = {
  fr: "fr-FR,fr;q=0.9,en-US;q=0.8,en;q=0.7",
  en: "en-US,en;q=0.9,fr;q=0.8",
} as const;

export type BrowserHeaderLanguage = keyof typeof BROWSER_ACCEPT_LANGUAGE;

/**
 * En-têtes d'un navigateur : page HTML ou appel JSON, dans la langue que la
 * source attend. Les en-têtes propres à un site (Referer, Origin, Cookie,
 * Content-Type) s'ajoutent par-dessus : `{ ...browserHeaders("html"), Referer }`.
 */
export function browserHeaders(
  kind: "html" | "json",
  language: BrowserHeaderLanguage = "fr",
): Record<string, string> {
  return {
    "User-Agent": CHROME_USER_AGENT,
    Accept: kind === "html" ? BROWSER_HTML_ACCEPT : BROWSER_JSON_ACCEPT,
    "Accept-Language": BROWSER_ACCEPT_LANGUAGE[language],
  };
}
