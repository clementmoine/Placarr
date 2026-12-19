/**
 * Image par défaut de chaque carte d'un jeu CCG Trader, indexée par l'ancien
 * identifiant de carte (`old_id`, celui de l'API Directus 8 et des sites qui
 * la citaient encore, comme Vintage Naruto `ccg-NNNNNN`). Les anciens ids
 * d'asset sont morts depuis la migration vers api2 : seul `old_id` relie
 * une carte d'hier à son image d'aujourd'hui.
 */
import { ccgtraderItemsUrl, fetchCcgtraderItems } from "./directus";
import { ccgtraderAssetUrl } from "./site";

type DirectusCardImage = {
  old_id?: number | string | null;
  default_variant_id?: {
    image_file?: string | null;
    image_url?: string | null;
  } | null;
};

export function ccgtraderCardImagesApiUrl(gameSlug: string): string {
  return ccgtraderItemsUrl(
    "card",
    ["set_id", "series_id", "game_id", "slug"],
    gameSlug,
    ["old_id", "default_variant_id.image_file", "default_variant_id.image_url"],
    -1,
  );
}

export function parseCcgtraderCardImages(
  rows: readonly DirectusCardImage[],
): Map<number, string> {
  const out = new Map<number, string>();
  for (const row of rows) {
    const oldId = Number(row.old_id);
    if (!row.old_id || !Number.isInteger(oldId)) continue;
    const variant = row.default_variant_id;
    const url = variant?.image_file
      ? ccgtraderAssetUrl(variant.image_file)
      : variant?.image_url?.trim() || null;
    if (url) out.set(oldId, url);
  }
  return out;
}

export async function fetchCcgtraderCardImages(opts: {
  gameSlug: string;
  signal?: AbortSignal;
}): Promise<Map<number, string>> {
  const rows = await fetchCcgtraderItems<DirectusCardImage>(
    ccgtraderCardImagesApiUrl(opts.gameSlug),
    opts.signal,
  );
  return parseCcgtraderCardImages(rows);
}
