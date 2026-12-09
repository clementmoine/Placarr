/**
 * AtariAge (atariage.com) : fiches des cartouches Atari, une par variante
 * d'étiquette, avec le scan de la face et celui de l'étiquette de tranche.
 *
 * Pages HTML sans challenge ni JSON : la liste de recherche donne, par
 * variante, l'éditeur, le nom de l'étiquette, la rareté et la région ; la
 * page « Cartridge Scan » donne les fichiers. Voir
 * `docs/catalogue_sources_underexploited.md` § AtariAge.
 */
import { load } from "cheerio";

import { fetchHtmlPage } from "@/lib/http/htmlPage";

export const ATARIAGE_ORIGIN = "https://atariage.com";

/** Système AtariAge (`SystemID`, dossier des scans) par plateforme. */
const SYSTEM_BY_PLATFORM: Record<string, string> = { atari2600: "2600" };

export function atariAgeSystem(
  platformKey: string | null | undefined,
): string | null {
  return SYSTEM_BY_PLATFORM[platformKey ?? ""] ?? null;
}

export type AtariAgeListRow = {
  softwareLabelId: string;
  title: string;
  company: string | null;
  /** Nom de la variante d'étiquette (« Standard », « Blue »…). */
  label: string | null;
  /** Rang de rareté du site (1 = le plus courant), `null` si indéterminé. */
  rarity: number | null;
  rarityLabel: string | null;
  /** Région telle que le site la nomme (« North America », « Europe »…). */
  region: string | null;
  tvFormat: string | null;
  hasCartScan: boolean;
};

function textLine(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

/** « Common+ - Click for more info » → « Common+ ». */
function keyTitle(title: string | undefined): string | null {
  return textLine(title?.replace(/ - Click for more info$/, "") ?? "") || null;
}

/** Lignes de la liste de recherche (`software_list.php`). */
export function parseAtariAgeSoftwareList(html: string): AtariAgeListRow[] {
  const $ = load(html);
  const softwareLink = 'a[href^="/software_page.php?SoftwareLabelID="]';
  const rows: AtariAgeListRow[] = [];
  for (const row of $("tr")) {
    const columns = $(row).children("td");
    const titleLink = columns.eq(0).children(softwareLink).first();
    const softwareLabelId = titleLink.attr("href")?.match(/=(\d+)$/)?.[1];
    if (!softwareLabelId) continue;

    const columnLink = (index: number) => columns.eq(index).find("a").first();
    const rarityRank = columns
      .eq(3)
      .find('img[src*="/rarity"][title]')
      .first()
      .attr("title")
      ?.match(/^\((\d+)\)$/)?.[1];
    rows.push({
      softwareLabelId,
      title: textLine(titleLink.text()),
      company: textLine(columnLink(1).text()) || null,
      label: textLine(columnLink(2).text()) || null,
      rarity: rarityRank ? Number(rarityRank) : null,
      rarityLabel: keyTitle(columnLink(3).attr("title")),
      region: keyTitle(columnLink(4).attr("title")),
      tvFormat: keyTitle(columnLink(5).attr("title")),
      hasCartScan:
        columns.eq(6).find('a[href*="cart_page.php?SoftwareLabelID="]').length >
        0,
    });
  }
  return rows;
}

export type AtariAgeCartScans = {
  /** Chemins sous l'origine (`/2600/carts/c_…_front.jpg`). */
  front: string | null;
  end: string | null;
};

/** Scans de la face et de la tranche (`cart_page.php`). */
export function parseAtariAgeCartPage(html: string): AtariAgeCartScans {
  const $ = load(html);
  const images = $("img[src]")
    .map((_, image) => $(image).attr("src"))
    .get()
    .filter((src) => /^\/\d+\/carts\/[^/]+\.(?:jpe?g|png|gif)$/i.test(src));
  return {
    front: images.find((path) => /_front\.\w+$/i.test(path)) ?? null,
    end: images.find((path) => /_end\.\w+$/i.test(path)) ?? null,
  };
}

export function atariAgeSoftwareUrl(softwareLabelId: string): string {
  return `${ATARIAGE_ORIGIN}/software_page.php?SoftwareLabelID=${softwareLabelId}`;
}

export function atariAgeCartPageUrl(softwareLabelId: string): string {
  return `${ATARIAGE_ORIGIN}/cart_page.php?SoftwareLabelID=${softwareLabelId}`;
}

export function atariAgeSearchUrl(system: string, title: string): string {
  const query = new URLSearchParams({ SystemID: system, searchValue: title });
  return `${ATARIAGE_ORIGIN}/software_list.php?${query}`;
}

const PAGE_OPTIONS = { referer: `${ATARIAGE_ORIGIN}/`, minLength: 500 };

export async function searchAtariAge(
  system: string,
  title: string,
): Promise<AtariAgeListRow[]> {
  const html = await fetchHtmlPage(
    atariAgeSearchUrl(system, title),
    PAGE_OPTIONS,
  );
  return html ? parseAtariAgeSoftwareList(html) : [];
}

export async function fetchAtariAgeCartScans(
  softwareLabelId: string,
): Promise<AtariAgeCartScans | null> {
  const html = await fetchHtmlPage(
    atariAgeCartPageUrl(softwareLabelId),
    PAGE_OPTIONS,
  );
  return html ? parseAtariAgeCartPage(html) : null;
}
