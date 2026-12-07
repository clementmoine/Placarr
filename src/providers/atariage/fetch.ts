/**
 * AtariAge (atariage.com) : fiches des cartouches Atari, une par variante
 * d'étiquette, avec le scan de la face et celui de l'étiquette de tranche.
 *
 * Pages HTML sans challenge ni JSON : la liste de recherche donne, par
 * variante, l'éditeur, le nom de l'étiquette, la rareté et la région ; la
 * page « Cartridge Scan » donne les fichiers. Voir
 * `docs/catalogue_sources_underexploited.md` § AtariAge.
 */
import { fetchHtmlPage } from "@/lib/http/htmlPage";
import { decodeHtmlLine } from "@/lib/text/html";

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

const ROW =
  /<tr>\s*<td[^>]*>\s*<a href="\/software_page\.php\?SoftwareLabelID=(\d+)">([\s\S]*?)<\/tr>/g;

function cells(rowHtml: string): string[] {
  return [...rowHtml.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1]);
}

function anchorText(cell: string | undefined): string | null {
  const text = cell?.match(/<a [^>]*>([\s\S]*?)<\/a>/)?.[1];
  const line = text ? decodeHtmlLine(text) : "";
  return line || null;
}

/** « Common+ - Click for more info » → « Common+ ». */
function keyTitle(cell: string | undefined): string | null {
  const title = cell?.match(/title="([^"]*?) - Click for more info"/)?.[1];
  return title ? decodeHtmlLine(title) : null;
}

/** Lignes de la liste de recherche (`software_list.php`). */
export function parseAtariAgeSoftwareList(html: string): AtariAgeListRow[] {
  const rows: AtariAgeListRow[] = [];
  for (const match of html.matchAll(ROW)) {
    const [, softwareLabelId, rest] = match;
    const titleHtml = rest.match(/^([\s\S]*?)<\/a>/)?.[1] ?? "";
    const columns = cells(`<td>${rest}`);
    const rarityLabel = keyTitle(columns[3]);
    const rarityRank = columns[3]?.match(/rarity(\d+)\.gif" title="\((\d+)\)"/);
    rows.push({
      softwareLabelId,
      title: decodeHtmlLine(titleHtml),
      company: anchorText(columns[1]),
      label: anchorText(columns[2]),
      rarity: rarityRank ? Number(rarityRank[2]) : null,
      rarityLabel,
      region: keyTitle(columns[4]),
      tvFormat: keyTitle(columns[5]),
      hasCartScan: /cart_page\.php\?SoftwareLabelID=/.test(columns[6] ?? ""),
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
  const images = [
    ...html.matchAll(/<img src="(\/\d+\/carts\/[^"]+\.(?:jpe?g|png|gif))"/gi),
  ].map((m) => m[1]);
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
