import { load, type CheerioAPI } from "cheerio";

import { elementLine } from "@/providers/shared/jsonLdHtml";

/**
 * Tuiles d'une page de liste Coleka, quel que soit le gabarit servi :
 * - historique : `<a class="lib_has_2_lines" data-id …>` (ou `lib_has_1_lines`
 *   sans référence) + `<h3 class="product-title">` + `<span class="ref">Ref. X</span>` ;
 * - « k5 » (servi depuis 2026-11) : `<article class="k5" data-id …>` +
 *   `<a class="k5-lien">` + `<h3>` + `<p>Ref. X</p>`.
 *
 * Les parseurs de chaque jeu filtrent ensuite `ref` selon leurs préfixes ;
 * un gabarit inconnu rend `[]` (honnête), jamais une tuile devinée.
 */

export type ColekaListingItem = {
  /** Identifiant Coleka (`data-id`), `""` s'il manque. */
  id: string;
  /** Chemin de la fiche (deep link de provenance). */
  href: string;
  title: string;
  /** Texte après « Ref. » (`NI-1363`, `Pr-096`…), `null` sans référence. */
  ref: string | null;
  thumbUrl: string | null;
};

/**
 * Le lien qui porte le titre : `lib_has_2_lines` avec « Ref. »,
 * `lib_has_1_lines` sans, et les dumps navigateur qui ajoutent des attributs.
 */
const LEGACY_TILE = "a[href]:has(h3.product-title)";
const K5_TILE = "article.k5";

type Tile = ReturnType<CheerioAPI>;

function thumbOf(tile: Tile): string | null {
  return (
    tile.find('img[src^="https://thumbs.coleka.com/"]').first().attr("src") ??
    null
  );
}

function refOf(text: string | undefined): string | null {
  const ref = text?.match(/^Ref\.\s*(.+?)\s*$/i)?.[1];
  if (!ref) return null;
  // k5 ajoute parfois l'année de sortie : `Ref. NI-01 · 2002`.
  return ref.replace(/\s*·\s*\d{4}$/, "") || null;
}

function tileId(tile: Tile): string {
  const id = tile.attr("data-id") ?? "";
  return /^\d+$/.test(id) ? id : "";
}

function legacyTile(tile: Tile): ColekaListingItem | null {
  const href = tile.attr("href");
  const title = elementLine(tile.find("h3.product-title").first());
  if (!href || !title) return null;
  return {
    id: tileId(tile),
    href,
    title,
    ref: refOf(elementLine(tile.find("span.ref").first())),
    thumbUrl: thumbOf(tile),
  };
}

function k5Tile(tile: Tile): ColekaListingItem | null {
  const href = tile.find("a.k5-lien").first().attr("href");
  const title = elementLine(tile.find("h3").first());
  if (!href || !title) return null;
  const refLine = tile
    .find("p")
    .toArray()
    .map((p) => elementLine(tile.find(p)))
    .find((line) => line && /^Ref\./i.test(line));
  return {
    id: tileId(tile),
    href,
    title,
    ref: refOf(refLine),
    thumbUrl: thumbOf(tile),
  };
}

function loadListing(html: string | CheerioAPI): CheerioAPI {
  return typeof html === "string" ? load(html) : html;
}

export function colekaListingItems(
  html: string | CheerioAPI,
): ColekaListingItem[] {
  const $ = loadListing(html);
  return $(`${LEGACY_TILE}, ${K5_TILE}`)
    .toArray()
    .map((node) => {
      const tile = $(node);
      return tile.is(K5_TILE) ? k5Tile(tile) : legacyTile(tile);
    })
    .filter((item): item is ColekaListingItem => item != null);
}

export type ColekaListingTemplate = "legacy" | "k5";

/** Gabarit d'une page de liste, `null` sans tuile (mur, page vide, inconnu). */
export function colekaListingTemplate(
  html: string,
): ColekaListingTemplate | null {
  const $ = loadListing(html);
  if ($(K5_TILE).length) return "k5";
  if ($(LEGACY_TILE).length) return "legacy";
  return null;
}

/**
 * Une lecture de liste n'est complète que si toutes ses pages viennent du
 * même gabarit : les deux n'ont ni la même taille de page (48 / 60) ni le même
 * tri, et le cache CDN de Coleka sert parfois l'ancien pour une page. Mélangées,
 * des cartes ne tombent sur aucune page. Les pages sans tuile (fin de liste)
 * ne comptent pas.
 */
export function colekaListingPagesCoherent(pages: readonly string[]): boolean {
  const templates = new Set(
    pages
      .map((html) => colekaListingTemplate(html))
      .filter((t): t is ColekaListingTemplate => t != null),
  );
  return templates.size <= 1;
}

/** « Page 1 sur 3 » au-dessus des tuiles — `null` si la page ne le dit pas. */
export function colekaListingPageCount(html: string): number | null {
  const m = /Page\s+\d+\s+(?:sur|of)\s+(\d+)/i.exec(html);
  const n = m ? Number.parseInt(m[1]!, 10) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * URLs d'une liste paginée d'après le nombre de pages qu'elle annonce :
 * la base est la 1re page, `?p=1` la 2e (k5, 60 tuiles par page).
 */
export function colekaListingPageUrls(
  baseUrl: string,
  pages: number,
): string[] {
  return Array.from({ length: Math.max(1, pages) }, (_, i) =>
    i === 0 ? baseUrl : `${baseUrl}?p=${i}`,
  );
}

/**
 * Pages à lire d'après la 1re (« Page 1 sur N » / « Page 1 of N ») ; à défaut,
 * la liste figée du parseur. Un calcul figé (48 par page avant k5, 60 depuis)
 * demandait des pages au-delà de la fin, servies périmées par le cache CDN.
 */
export function colekaListingUrlsFromFirstPage(
  firstPage: string,
  fallback: string[],
): string[] {
  const count = colekaListingPageCount(firstPage);
  return count && fallback[0]
    ? colekaListingPageUrls(fallback[0], count)
    : fallback;
}
