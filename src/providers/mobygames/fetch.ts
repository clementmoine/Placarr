import { httpGet } from "@/lib/http/httpClient";

import { isMobyGamesQuotaBlocked, markMobyGamesQuotaHit } from "./quota";

export const MOBYGAMES_API_BASE = "https://api.mobygames.com/v1";
export const MOBYGAMES_API_KEY_ENV = "MOBYGAMES_API_KEY";

/** Doc API : « max request rate of 1 per/second ». Une marge de 100 ms. */
const MOBYGAMES_MIN_INTERVAL_MS = 1_100;
const MOBYGAMES_TIMEOUT_MS = 10_000;
/** La liste des plateformes bouge rarement : une lecture par jour suffit. */
const PLATFORMS_TTL_MS = 24 * 60 * 60 * 1000;

export type MobyGamesPlatformRef = {
  platform_id: number;
  platform_name: string;
  first_release_date?: string | null;
};

export type MobyGamesGenre = {
  genre_category?: string | null;
  genre_category_id?: number | null;
  genre_id: number;
  genre_name: string;
};

export type MobyGamesImage = {
  caption?: string | null;
  image?: string | null;
  thumbnail_image?: string | null;
  width?: number | null;
  height?: number | null;
  platforms?: string[] | null;
};

export type MobyGamesGame = {
  game_id: number;
  title: string;
  moby_url?: string | null;
  description?: string | null;
  alternate_titles?: { title: string; description?: string | null }[] | null;
  genres?: MobyGamesGenre[] | null;
  moby_score?: number | null;
  num_votes?: number | null;
  official_url?: string | null;
  platforms?: MobyGamesPlatformRef[] | null;
  sample_cover?: MobyGamesImage | null;
  sample_screenshots?: MobyGamesImage[] | null;
};

export type MobyGamesCompany = {
  company_id: number;
  company_name: string;
  role?: string | null;
};

export type MobyGamesRelease = {
  companies?: MobyGamesCompany[] | null;
  countries?: string[] | null;
  description?: string | null;
  /** Forme non documentée (vide dans l'échantillon) : lue, jamais exploitée. */
  product_codes?: unknown[] | null;
  release_date?: string | null;
};

export type MobyGamesGamePlatform = {
  game_id: number;
  platform_id: number;
  platform_name: string;
  first_release_date?: string | null;
  attributes?:
    | {
        attribute_category_name?: string | null;
        attribute_name?: string | null;
      }[]
    | null;
  releases?: MobyGamesRelease[] | null;
};

export type MobyGamesCover = {
  image?: string | null;
  thumbnail_image?: string | null;
  scan_of?: string | null;
  description?: string | null;
  comments?: string | null;
  width?: number | null;
  height?: number | null;
};

export type MobyGamesCoverGroup = {
  countries?: string[] | null;
  comments?: string | null;
  covers?: MobyGamesCover[] | null;
};

/** Clé lue à l'appel, jamais à l'import. */
export function getMobyGamesApiKey(): string | null {
  return process.env[MOBYGAMES_API_KEY_ENV]?.trim() || null;
}

type MobyGetOptions = { cacheTtlMs?: number };

async function mobyGet<T>(
  path: string,
  params: Record<string, string | number | undefined> = {},
  options: MobyGetOptions = {},
): Promise<T | null> {
  const apiKey = getMobyGamesApiKey();
  if (!apiKey || isMobyGamesQuotaBlocked()) return null;

  try {
    const response = await httpGet<T>(`${MOBYGAMES_API_BASE}${path}`, {
      // axios encode chaque valeur : une clé contenant `+` reste valide.
      params: { ...params, api_key: apiKey },
      timeout: MOBYGAMES_TIMEOUT_MS,
      minIntervalMs: MOBYGAMES_MIN_INTERVAL_MS,
      cacheTtlMs: options.cacheTtlMs,
      validateStatus: (status) => status < 500,
    });
    if (response.status === 429) {
      markMobyGamesQuotaHit();
      console.warn("[MobyGames] API quota exceeded — pausing lookups for 1h");
      return null;
    }
    if (response.status >= 400) return null;
    return response.data;
  } catch (error) {
    console.warn(`[MobyGames] ${path} failed`, error);
    return null;
  }
}

export async function fetchMobyGamesPlatforms(): Promise<
  MobyGamesPlatformRef[]
> {
  const data = await mobyGet<{ platforms?: MobyGamesPlatformRef[] }>(
    "/platforms",
    {},
    { cacheTtlMs: PLATFORMS_TTL_MS },
  );
  return data?.platforms ?? [];
}

export async function searchMobyGamesByTitle(
  title: string,
  platformId?: number | null,
): Promise<MobyGamesGame[]> {
  // Doc : « Title filter must be <= 128 characters ».
  const trimmed = title.trim().slice(0, 128);
  if (!trimmed) return [];
  const data = await mobyGet<{ games?: MobyGamesGame[] }>("/games", {
    title: trimmed,
    platform: platformId ?? undefined,
    format: "normal",
    limit: 10,
  });
  return data?.games ?? [];
}

export async function fetchMobyGamesGamePlatform(
  gameId: number,
  platformId: number,
): Promise<MobyGamesGamePlatform | null> {
  return mobyGet<MobyGamesGamePlatform>(
    `/games/${gameId}/platforms/${platformId}`,
  );
}

export async function fetchMobyGamesCovers(
  gameId: number,
  platformId: number,
): Promise<MobyGamesCoverGroup[]> {
  const data = await mobyGet<{ cover_groups?: MobyGamesCoverGroup[] }>(
    `/games/${gameId}/platforms/${platformId}/covers`,
  );
  return data?.cover_groups ?? [];
}

export async function fetchMobyGamesScreenshots(
  gameId: number,
  platformId: number,
): Promise<MobyGamesImage[]> {
  const data = await mobyGet<{ screenshots?: MobyGamesImage[] }>(
    `/games/${gameId}/platforms/${platformId}/screenshots`,
  );
  return data?.screenshots ?? [];
}

export async function pingMobyGames(): Promise<{
  ok: boolean;
  latency: number;
  error?: string;
}> {
  const apiKey = getMobyGamesApiKey();
  if (!apiKey) {
    return { ok: false, latency: 0, error: `${MOBYGAMES_API_KEY_ENV} missing` };
  }
  const start = Date.now();
  try {
    const response = await httpGet<{ genres?: unknown[] }>(
      `${MOBYGAMES_API_BASE}/genres`,
      {
        params: { api_key: apiKey },
        timeout: 5_000,
        minIntervalMs: MOBYGAMES_MIN_INTERVAL_MS,
        retries: 1,
        validateStatus: () => true,
      },
    );
    const latency = Date.now() - start;
    if (response.status === 429) {
      markMobyGamesQuotaHit();
      return { ok: false, latency, error: "MobyGames API quota exceeded" };
    }
    if (response.status === 401) {
      return { ok: false, latency, error: "MobyGames API key rejected (401)" };
    }
    const ok = response.status === 200;
    return { ok, latency, error: ok ? undefined : `HTTP ${response.status}` };
  } catch (error) {
    return {
      ok: false,
      latency: Date.now() - start,
      error: error instanceof Error ? error.message : "Request failed",
    };
  }
}
