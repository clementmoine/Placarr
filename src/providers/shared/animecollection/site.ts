/**
 * animecollection.fr — pages de série (`cartes.php?…&ids=N`) et pages détail
 * d'une carte : la même grille de blocs `.bc_cadre`, un libellé imprimé
 * (`.bc_texte_numero`) au-dessus de la vignette `h100_<id>_carte.jpg`.
 *
 * Seul le format du site est ici : quels libellés retenir (numéros, `SD4`,
 * pas « Album ») et où ranger les faces restent à chaque pack.
 */
import { load, type CheerioAPI } from "cheerio";

type Selection = ReturnType<CheerioAPI>;

import { downloadCardFaceBytes } from "@/providers/shared/cardCatalogue/faceInstall";

export const ANIMECOLLECTION_ORIGIN = "http://www.animecollection.fr";

export type AnimeCollectionImageSize = "h100" | "h400" | "h3000";

/** Face d'une carte : `cartes/<série>/<taille>_<id>_carte.jpg`. */
export function animeCollectionCardImageUrl(
  setPath: string,
  acId: string,
  size: AnimeCollectionImageSize,
): string {
  return `${ANIMECOLLECTION_ORIGIN}/cartes/${setPath}/${size}_${acId.trim()}_carte.jpg`;
}

/** Image annexe (le dos) : `cartes/<série>/<id>/<taille>_<image>_carte_image.jpg`. */
export function animeCollectionBackImageUrl(
  setPath: string,
  acId: string,
  imageId: string,
  size: AnimeCollectionImageSize,
): string {
  return `${ANIMECOLLECTION_ORIGIN}/cartes/${setPath}/${acId.trim()}/${size}_${imageId.trim()}_carte_image.jpg`;
}

/** Page détail d'une carte (fragment HTML chargé par le site en AJAX). */
export function animeCollectionCardDetailUrl(acId: string): string {
  return `${ANIMECOLLECTION_ORIGIN}/traitements_ajax/get_infos_detail_carte.php?id=${acId.trim()}`;
}

const CARD_THUMB_RE = /h100_(\d+)_carte\./;
const CARD_DETAIL_RE = /afficher_detail\('(\d+)'/;
const BACK_THUMB_RE = /h100_(\d+)_carte_image\./;
const BACK_DETAIL_RE = /afficher_detail_img\('(\d+)'/;

/**
 * Image qui suit un libellé : dans le bloc de la carte (`.bc_cadre`) quand la
 * page en a un, sinon la première image après le libellé.
 */
function imagesAfter(label: Selection, block: string): Selection {
  const scope = label.closest(block);
  return scope.length ? scope.find("img") : label.nextAll("img");
}

function idFrom(
  $: CheerioAPI,
  images: Selection,
  thumb: RegExp,
  detail: RegExp,
): string | undefined {
  for (const node of images.toArray()) {
    const img = $(node);
    const id =
      thumb.exec(img.attr("src") ?? "")?.[1] ??
      detail.exec(img.attr("onclick") ?? "")?.[1];
    if (id) return id;
  }
  return undefined;
}

/**
 * Grille d'une page de série : libellé imprimé de chaque bloc (`1`, `SD4`,
 * « Album »…) et id de sa carte, lu sur la vignette `h100_<id>_carte` du même
 * bloc (ou sur son `afficher_detail('<id>')`). Ordre de la page.
 */
export function parseAnimeCollectionGrid(
  html: string,
): { label: string; acId: string }[] {
  const $ = load(html);
  const out: { label: string; acId: string }[] = [];
  for (const node of $(".bc_texte_numero").toArray()) {
    const label = $(node).text().trim();
    const acId = idFrom(
      $,
      imagesAfter($(node), ".bc_cadre"),
      CARD_THUMB_RE,
      CARD_DETAIL_RE,
    );
    if (label && acId) out.push({ label, acId });
  }
  return out;
}

/** Id de l'image du dos sur la page détail (bloc « Dos de la carte »). */
export function parseAnimeCollectionBackImageId(html: string): string | null {
  const $ = load(html);
  const title = $(".bc_texte_numero")
    .toArray()
    .find((el) => /^dos de la carte$/i.test($(el).text().trim()));
  if (!title) return null;
  const head = $(title).closest(".bc_cadre_numero");
  const images = head.length
    ? head.nextAll(".bc_cadre_carte").first().find("img")
    : $(title).nextAll("img");
  return idFrom($, images, BACK_THUMB_RE, BACK_DETAIL_RE) ?? null;
}

/** Image du site, avec la page qui l'affiche en référent ; `null` si absente ou trop petite. */
export function downloadAnimeCollectionImage(
  url: string,
  referer: string,
  minBytes: number,
): Promise<Buffer | null> {
  return downloadCardFaceBytes(url, { referer, minBytes, timeoutMs: 40_000 });
}

/** Première image obtenue dans l'ordre donné (la HD, puis la h400…). */
export async function downloadFirstAnimeCollectionImage(
  urls: readonly string[],
  referer: string,
  minBytes: number,
): Promise<Buffer | null> {
  for (const url of urls) {
    const buf = await downloadAnimeCollectionImage(url, referer, minBytes);
    if (buf) return buf;
  }
  return null;
}
