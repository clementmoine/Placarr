/**
 * iiDB : plateformes (API JSON paginée par 50) puis logos / icônes d'une
 * plateforme (pages rendues côté serveur). Tout passe par `@/lib/http`, avec
 * le repli anti-bot partagé si une page de challenge apparaît.
 */
import { httpGet } from "@/lib/http/httpClient";
import { isVideoGamePlatformName } from "@/core/identify/platforms/platformList";

import {
  IIDB_BASE_URL,
  parseIidbPlatformAssets,
  parseIidbPlatforms,
  type IidbPlatform,
  type IidbPlatformAsset,
  type IidbPlatformAssetKind,
} from "./parse";

/** Taille de page imposée par l'API aux appels anonymes. */
const PLATFORM_PAGE_SIZE = 50;
/** Garde-fou : l'API compte ~300 plateformes. */
const PLATFORM_PAGE_LIMIT = 20;
const PLATFORM_LIST_CACHE_MS = 24 * 60 * 60 * 1000;
const ASSET_PAGE_CACHE_MS = 6 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 15_000;

export async function fetchIidbPlatforms(
  signal?: AbortSignal,
): Promise<IidbPlatform[]> {
  const platforms: IidbPlatform[] = [];
  for (let page = 0; page < PLATFORM_PAGE_LIMIT; page += 1) {
    const url = `${IIDB_BASE_URL}/api/v1/platforms/search/enriched?skip=${page * PLATFORM_PAGE_SIZE}&limit=${PLATFORM_PAGE_SIZE}&sort_by=asset_count`;
    const response = await httpGet<unknown>(url, {
      timeout: REQUEST_TIMEOUT_MS,
      cacheTtlMs: PLATFORM_LIST_CACHE_MS,
      signal,
    });
    const rows = Array.isArray(response.data) ? response.data : [];
    platforms.push(...parseIidbPlatforms(rows));
    if (rows.length < PLATFORM_PAGE_SIZE) break;
  }
  return platforms;
}

/**
 * Les plateformes iiDB qui portent **exactement** le nom de la nôtre, la plus
 * fournie d'abord (« Sega Mega Drive » avant « Sega Genesis »).
 */
export function iidbPlatformsForKey(
  platforms: readonly IidbPlatform[],
  platformKey: string,
): IidbPlatform[] {
  return platforms
    .filter((platform) => isVideoGamePlatformName(platformKey, platform.name))
    .sort((a, b) => b.gameCount - a.gameCount || b.assetCount - a.assetCount);
}

export async function fetchIidbPlatformAssets(
  platformId: number,
  kind: IidbPlatformAssetKind,
  signal?: AbortSignal,
): Promise<IidbPlatformAsset[]> {
  const path = kind === "platform_logo" ? "logos" : "icons";
  const response = await httpGet<string>(
    `${IIDB_BASE_URL}/platforms/${platformId}/${path}`,
    {
      responseType: "text",
      timeout: REQUEST_TIMEOUT_MS,
      hostProfile: "scrape",
      cacheTtlMs: ASSET_PAGE_CACHE_MS,
      signal,
    },
  );
  return typeof response.data === "string"
    ? parseIidbPlatformAssets(response.data, platformId)
    : [];
}
