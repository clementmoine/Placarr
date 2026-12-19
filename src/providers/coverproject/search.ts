/**
 * Recherche du site The Cover Project : `view.php?searchstring=` liste les jeux
 * (« Titre (Plateforme) »), la page `view.php?game_id=N` liste leurs jaquettes
 * avec le pays de chacune et son image sur le CDN.
 *
 * Le site répond 403 en direct : les deux pages passent par le repli anti-bot
 * partagé. Une page de jeu n'est ouverte que pour un titre identique sur la
 * même plateforme — une jaquette d'un autre jeu serait un faux positif.
 */
import { detectPlatformKey } from "@/core/identify/query";
import {
  coverRegionRoleFromReleaseSignals,
  regionRank,
} from "@/core/locale/preference";
import { load } from "cheerio";

import { fetchHtmlPage } from "@/lib/http/htmlPage";
import { cleanHtmlLine } from "@/lib/text/html";
import { elementLine } from "@/providers/shared/jsonLdHtml";

import {
  resolveCoverProjectPlatformKey,
  slugCoverProjectTitle,
  stripLeadingArticles,
} from "./cdnLookup";

const SITE_BASE = "https://www.thecoverproject.net";
const RETAIL_COVER_LABEL = "retail cover";

export type CoverProjectSearchHit = {
  gameId: string;
  title: string;
  platformLabel: string | null;
};

export type CoverProjectGameCover = {
  coverId: string;
  label: string;
  /** Code du drapeau affiché par le site (`us`, `gb`, `fr`…). */
  country: string | null;
  imageUrl: string | null;
};

export type CoverProjectSiteCover = {
  url: string;
  /** Page du jeu sur le site : la citation de la jaquette. */
  sourceUrl: string;
  country: string | null;
};

/**
 * Le site cherche la chaîne telle quelle dans ses titres, qui n'ont pas de
 * séparateur de sous-titre (« Delta Force Urban Warfare ») : `:`, `–` et ` - `
 * deviennent des espaces ; le tiret d'un mot (« Spider-Man ») reste.
 */
function coverProjectSearchQuery(name: string): string {
  return name
    .replace(/\s*[:–—]\s*|\s+-\s+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function coverProjectSearchUrl(name: string): string {
  return `${SITE_BASE}/view.php?searchstring=${encodeURIComponent(coverProjectSearchQuery(name))}`;
}

export function coverProjectGameUrl(gameId: string): string {
  return `${SITE_BASE}/view.php?game_id=${gameId}`;
}

export function parseCoverProjectSearchResults(
  html: string,
): CoverProjectSearchHit[] {
  const $ = load(html);
  const hits: CoverProjectSearchHit[] = [];
  const seen = new Set<string>();
  for (const anchor of $('a[href*="view.php?game_id="]').toArray()) {
    const gameId = $(anchor)
      .attr("href")
      ?.match(/view\.php\?game_id=(\d+)$/)?.[1];
    // Un lien de jeu n'a que du texte (« Titre (Plateforme) »).
    if (!gameId || $(anchor).children().length > 0) continue;
    const label = elementLine($(anchor)) ?? "";
    if (!label || seen.has(gameId)) continue;
    seen.add(gameId);
    const platform = label.match(/^(.*\S)\s*\(([^()]+)\)$/);
    hits.push({
      gameId,
      title: platform ? platform[1] : label,
      platformLabel: platform ? platform[2].trim() : null,
    });
  }
  return hits;
}

function titleKey(value: string): string {
  return slugCoverProjectTitle(stripLeadingArticles(value));
}

/**
 * Le jeu dont le titre est identique (casse, ponctuation et articles mis à
 * part) sur la plateforme de l'objet. Sans plateforme connue, seulement s'il
 * n'a pas d'homonyme dans les résultats.
 */
export function pickCoverProjectGame(
  hits: readonly CoverProjectSearchHit[],
  name: string,
  platformKey: string | null,
): CoverProjectSearchHit | null {
  const wanted = titleKey(name);
  if (!wanted) return null;
  const sameTitle = hits.filter((hit) => titleKey(hit.title) === wanted);
  if (platformKey) {
    return (
      sameTitle.find(
        (hit) =>
          hit.platformLabel != null &&
          detectPlatformKey(hit.platformLabel) === platformKey,
      ) ?? null
    );
  }
  return sameTitle.length === 1 ? sameTitle[0] : null;
}

export function parseCoverProjectGameCovers(
  html: string,
): CoverProjectGameCover[] {
  const $ = load(html);
  // La jaquette affichée n'a pas de `showThumb` : son image est celle du détail.
  const detailsImage = $("h3")
    .filter((_, heading) => /^\s*Cover Details/i.test($(heading).text()))
    .first()
    .prev("img")
    .attr("src")
    ?.trim();
  const selectedImage = detailsImage?.startsWith("https://")
    ? detailsImage
    : null;

  const covers: CoverProjectGameCover[] = [];
  for (const item of $("#covers > ul > li").toArray()) {
    const link = $(item).find('a[href*="cover_id="]').first();
    const coverId = link.attr("href")?.match(/view\.php\?cover_id=(\d+)/)?.[1];
    if (!coverId) continue;
    // « Retail Cover<br /><span>Format…</span> » : le texte avant le saut.
    const label =
      cleanHtmlLine((link.html() ?? "").split(/<br\s*\/?>/i)[0] ?? "") ?? "";
    const country =
      $(item)
        .find('img[src*="/images/flags/"]')
        .attr("src")
        ?.match(/\/images\/flags\/([a-z]{2,3})\.png/i)?.[1]
        .toLowerCase() ?? null;
    const thumb = link
      .attr("onmouseover")
      ?.match(/showThumb\(\s*'\d+'\s*,\s*'([^']+)'\s*\)/)?.[1];
    const selected = $(item).hasClass("tabSelected");
    covers.push({
      coverId,
      label,
      country,
      imageUrl: thumb ?? (selected ? selectedImage : null),
    });
  }
  return covers;
}

/** La jaquette du commerce (pas un label ni une custom) de la région préférée. */
export function pickCoverProjectRetailCover(
  covers: readonly CoverProjectGameCover[],
): CoverProjectGameCover | null {
  const retail = covers.filter(
    (cover) =>
      cover.imageUrl && cover.label.toLowerCase() === RETAIL_COVER_LABEL,
  );
  let best: CoverProjectGameCover | null = null;
  let bestRank = Number.POSITIVE_INFINITY;
  for (const cover of retail) {
    const rank = regionRank(coverRegionRoleFromReleaseSignals(cover.country));
    if (rank < bestRank) {
      best = cover;
      bestRank = rank;
    }
  }
  return best;
}

export async function fetchCoverFromCoverProjectSite(
  name: string,
  platformName: string,
  signal?: AbortSignal,
): Promise<CoverProjectSiteCover | null> {
  const searchHtml = await fetchHtmlPage(coverProjectSearchUrl(name), {
    flare: true,
    referer: `${SITE_BASE}/`,
    signal,
  });
  if (!searchHtml) return null;
  const game = pickCoverProjectGame(
    parseCoverProjectSearchResults(searchHtml),
    name,
    resolveCoverProjectPlatformKey(name, platformName),
  );
  if (!game) return null;

  const sourceUrl = coverProjectGameUrl(game.gameId);
  const gameHtml = await fetchHtmlPage(sourceUrl, {
    flare: true,
    referer: coverProjectSearchUrl(name),
    signal,
  });
  if (!gameHtml) return null;
  const cover = pickCoverProjectRetailCover(
    parseCoverProjectGameCovers(gameHtml),
  );
  if (!cover?.imageUrl) return null;
  return { url: cover.imageUrl, sourceUrl, country: cover.country };
}
