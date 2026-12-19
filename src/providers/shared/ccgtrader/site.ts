/**
 * CCG Trader (ccgtrader.net) — Directus-backed community CCG database.
 *
 * SPA shells at `/games/{slug}`; live data through the Directus REST API at
 * `api2.ccgtrader.co.uk` (`/items/game`, `/items/set`, `/items/card`). The
 * former `api.ccgtrader.co.uk/_/…` (Directus 8) answers 404 since the
 * migration observed 2026-12-19. Card art = Directus assets
 * (`/assets/{uuid}`), same family as Vintage Naruto.
 *
 * Shared stays provider-blind: call sites pass the site slug (`urlTitle`).
 */

export const CCGTRADER_WWW_ORIGIN = "https://www.ccgtrader.net";
export const CCGTRADER_API_ORIGIN = "https://api2.ccgtrader.co.uk";

export const CCGTRADER_ITEMS_BASE = `${CCGTRADER_API_ORIGIN}/items`;

export function ccgtraderGamePageUrl(urlTitle: string): string {
  return `${CCGTRADER_WWW_ORIGIN}/games/${urlTitle}`;
}

export function ccgtraderAssetUrl(
  assetId: string,
  key?: "card-medium" | "card-large",
): string {
  const base = `${CCGTRADER_API_ORIGIN}/assets/${assetId}`;
  return key ? `${base}?key=${key}` : base;
}

/** Fields the SPA loads for a game page. */
export const CCGTRADER_GAME_FIELDS = [
  "id",
  "name",
  "slug",
  "publisher",
  "publication_date",
  "in_print",
  "website",
  "description",
] as const;

/**
 * Fields the SPA loads for a game's set list. `status` is closed to the
 * public role on api2: asking for it fails the whole request.
 */
export const CCGTRADER_SET_FIELDS = [
  "id",
  "name",
  "slug",
  "release_date",
  "sort",
  "series_id.id",
  "series_id.name",
  "series_id.sort",
] as const;
