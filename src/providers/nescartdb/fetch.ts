/**
 * NesCartDB (nescartdb.com) : une fiche par édition de cartouche NES, avec la
 * photo de son dessus, où se lit l'étiquette de tranche.
 *
 * Pages HTML, parfois refusées par un challenge (l'appelant s'arrête alors) : la recherche donne le titre, le drapeau
 * de la région, l'éditeur et la référence ; la fiche donne la photo. Voir
 * `docs/catalogue_sources_underexploited.md` § NesCartDB.
 */
import { load } from "cheerio";

import { fetchHtmlPage } from "@/lib/http/htmlPage";

export const NESCARTDB_ORIGIN = "https://nescartdb.com";

export type NesCartDbRow = {
  profileId: string;
  title: string;
  /** Région telle que le site la nomme (« USA », « Europe », « Japan »…). */
  region: string | null;
  publisher: string | null;
  /** Référence du jeu (« NES-B4-USA »). */
  catalogId: string | null;
};

function textLine(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

/** Lignes de la recherche par titre (`/search/basic`). */
export function parseNesCartDbSearch(html: string): NesCartDbRow[] {
  const $ = load(html);
  const rows: NesCartDbRow[] = [];
  for (const row of $("tr[id^='c']")) {
    const link = $(row).find('a.result[href^="/profile/view/"]').first();
    const profileId = link.attr("href")?.match(/^\/profile\/view\/(\d+)/)?.[1];
    if (!profileId) continue;
    rows.push({
      profileId,
      title: textLine(link.text()),
      region:
        $(row).find('img[src*="/flag_"]').first().attr("title")?.trim() || null,
      publisher:
        textLine($(row).find('a[href*="publisher="]').first().text()) || null,
      catalogId: textLine($(row).children("td").eq(4).text()) || null,
    });
  }
  return rows;
}

/**
 * Photo du dessus d'une fiche (`/profile/view/<id>`) : chemin sous l'origine,
 * dans la taille que montre la page de l'image.
 */
export function parseNesCartDbTopPhoto(html: string): string | null {
  const src = load(html)('a[href$="?position=cart_top"] img')
    .first()
    .attr("src");
  const file = src?.match(/^\/images\/\d+\/([\w-]+\.\w+)$/)?.[1];
  return file ? `/images/700/${file}` : null;
}

export function nesCartDbProfileUrl(profileId: string): string {
  return `${NESCARTDB_ORIGIN}/profile/view/${profileId}`;
}

export function nesCartDbSearchUrl(title: string): string {
  const query = new URLSearchParams({ keywords: title, kwtype: "game" });
  return `${NESCARTDB_ORIGIN}/search/basic?${query}`;
}

const PAGE_OPTIONS = { referer: `${NESCARTDB_ORIGIN}/`, minLength: 500 };

/** Lignes trouvées, ou `null` si le site n'a pas donné la page. */
export async function searchNesCartDb(
  title: string,
): Promise<NesCartDbRow[] | null> {
  const html = await fetchHtmlPage(nesCartDbSearchUrl(title), PAGE_OPTIONS);
  return html ? parseNesCartDbSearch(html) : null;
}

/** Photo du dessus, `null` si la fiche n'en a pas, `undefined` si refusée. */
export async function fetchNesCartDbTopPhoto(
  profileId: string,
): Promise<string | null | undefined> {
  const html = await fetchHtmlPage(
    nesCartDbProfileUrl(profileId),
    PAGE_OPTIONS,
  );
  return html ? parseNesCartDbTopPhoto(html) : undefined;
}
