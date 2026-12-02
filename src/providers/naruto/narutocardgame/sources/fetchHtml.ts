import { httpGet } from "@/lib/http/httpClient";
import { SAFARI_USER_AGENT } from "@/lib/http/userAgents";

/** Page HTML d'un site de cartes Naruto (200 seulement), ou `null`. */
export async function fetchHtml(
  url: string,
  referer: string,
): Promise<string | null> {
  try {
    const res = await httpGet<string>(url, {
      headers: {
        "User-Agent": SAFARI_USER_AGENT,
        Accept: "text/html,application/xhtml+xml",
        Referer: referer,
      },
      responseType: "text",
      timeout: 40_000,
      validateStatus: (s) => s === 200,
    });
    return typeof res.data === "string" ? res.data : null;
  } catch {
    return null;
  }
}
