import { httpGet } from "@/lib/http/httpClient";
import { pickBestKnownTitleMatch } from "@/core/enrich/titles/knownTitleMatch";
import {
  resolveGameAttachmentPlatformKey,
  withMetadataPlatformKeys,
} from "@/core/enrich/media/platformKeyStamp";
import { detectShelfGamePlatformKey } from "@/core/enrich/platform";
import type {
  MetadataAttachment,
  MetadataResult,
} from "@/types/metadataProvider";
import { readEnv } from "@/lib/env";
import { createLog } from "@/lib/log";

const steamGridDBLog = createLog("SteamGridDB");

const STEAMGRIDDB_API_BASE = "https://www.steamgriddb.com/api/v2";
const REQUEST_TIMEOUT_MS = 8000;

interface SteamGridDbResponse<T> {
  success?: boolean;
  data?: T;
  errors?: string[];
}

interface SteamGridDbGame {
  id: number;
  name?: string | null;
  types?: string[] | null;
  verified?: boolean | null;
}

interface SteamGridDbAsset {
  height?: number | null;
  id?: number | null;
  style?: string | null;
  thumb?: string | null;
  url?: string | null;
  width?: number | null;
}

function getSteamGridDbApiKey() {
  return readEnv(["STEAMGRIDDB_API_KEY", "STEAM_GRID_DB_API_KEY"]) || "";
}

async function fetchSteamGridDbJson<T>(
  path: string,
  params: Record<string, string | number | boolean | undefined> = {},
): Promise<T | null> {
  const apiKey = getSteamGridDbApiKey();
  if (!apiKey) return null;

  const res = await httpGet<SteamGridDbResponse<T>>(
    `${STEAMGRIDDB_API_BASE}${path}`,
    {
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      params,
      timeout: REQUEST_TIMEOUT_MS,
      validateStatus: (status) => status >= 200 && status < 300,
    },
  );

  return res.data?.data ?? null;
}

/**
 * Le jeu le plus proche d'un titre connu de l'objet (requête + `MatchContext`),
 * puis le « vérifié » à score égal. Trier sur « vérifié » seul prenait le
 * premier épisode venu d'une série dont tous les titres se ressemblent.
 */
export function pickBestGame(
  games: SteamGridDbGame[],
  requestedName: string,
  knownTitles: readonly string[] = [],
): SteamGridDbGame | null {
  return pickBestKnownTitleMatch(
    games,
    (game) => game.name,
    [requestedName, ...knownTitles],
    {
      preferOnTie: (a, b) =>
        Number(Boolean(b.verified)) - Number(Boolean(a.verified)),
    },
  );
}

function assetUrl(asset: SteamGridDbAsset): string | null {
  return asset.url || asset.thumb || null;
}

function gridRoleForStyle(style?: string | null, isVertical = true): string {
  const normalized = (style || "").toLowerCase();
  if (normalized === "material") {
    return isVertical ? "3d-grid-vertical" : "3d-grid-horizontal";
  }
  return isVertical ? "grid-vertical" : "grid-horizontal";
}

function buildGridAttachments(grids?: SteamGridDbAsset[] | null) {
  if (!grids) return [];

  return grids.slice(0, 10).flatMap((grid) => {
    const url = assetUrl(grid);
    if (!url) return [];

    const isVertical =
      typeof grid.width === "number" &&
      typeof grid.height === "number" &&
      grid.height > grid.width;

    return [
      {
        type: isVertical ? "cover" : "artwork",
        title: grid.style ? `SteamGridDB - ${grid.style}` : "SteamGridDB",
        url,
        role: gridRoleForStyle(grid.style, isVertical),
        source: "steamgriddb",
      } satisfies MetadataAttachment,
    ];
  });
}

function buildBackgroundAttachments(heroes?: SteamGridDbAsset[] | null) {
  if (!heroes) return [];

  return heroes.slice(0, 4).flatMap((hero) => {
    const url = assetUrl(hero);
    if (!url) return [];
    return [
      {
        type: "background",
        title: hero.style ? `SteamGridDB - ${hero.style}` : "SteamGridDB Hero",
        url,
        source: "steamgriddb",
      } satisfies MetadataAttachment,
    ];
  });
}

function buildLogoAttachments(logos?: SteamGridDbAsset[] | null) {
  if (!logos) return [];

  return logos.slice(0, 4).flatMap((logo) => {
    const url = assetUrl(logo);
    if (!url) return [];
    return [
      {
        type: "logo",
        title: logo.style ? `SteamGridDB - ${logo.style}` : "SteamGridDB Logo",
        url,
        source: "steamgriddb",
      } satisfies MetadataAttachment,
    ];
  });
}

export async function fetchFromSteamGridDB(
  name: string,
  context: {
    platform?: string | null;
    shelfName?: string | null;
    /** Titres déjà connus de l'objet (`MatchContext`). */
    knownTitles?: readonly string[];
  } = {},
): Promise<MetadataResult | null> {
  if (!getSteamGridDbApiKey()) return null;

  try {
    const games = await fetchSteamGridDbJson<SteamGridDbGame[]>(
      `/search/autocomplete/${encodeURIComponent(name)}`,
    );
    const game = pickBestGame(games || [], name, context.knownTitles);
    if (!game?.id) return null;

    const [gridsResult, heroesResult, logosResult] = await Promise.allSettled([
      fetchSteamGridDbJson<SteamGridDbAsset[]>(`/grids/game/${game.id}`, {
        dimensions: "600x900,342x482,660x930,920x430",
        nsfw: false,
        humor: false,
        limit: 10,
      }),
      fetchSteamGridDbJson<SteamGridDbAsset[]>(`/heroes/game/${game.id}`, {
        nsfw: false,
        humor: false,
        limit: 4,
      }),
      fetchSteamGridDbJson<SteamGridDbAsset[]>(`/logos/game/${game.id}`, {
        nsfw: false,
        humor: false,
        limit: 4,
      }),
    ]);

    const grids = gridsResult.status === "fulfilled" ? gridsResult.value : null;
    const heroes =
      heroesResult.status === "fulfilled" ? heroesResult.value : null;
    const logos = logosResult.status === "fulfilled" ? logosResult.value : null;
    const attachments = [
      ...buildGridAttachments(grids),
      ...buildBackgroundAttachments(heroes),
      ...buildLogoAttachments(logos),
    ];
    const cover = attachments.find((attachment) => attachment.type === "cover");
    const background = attachments.find(
      (attachment) => attachment.type === "background",
    );

    const platformKey = resolveGameAttachmentPlatformKey({
      requestedPlatform:
        context.platform ??
        (context.shelfName
          ? detectShelfGamePlatformKey(context.shelfName)
          : undefined),
      shelfName: context.shelfName,
      title: game.name,
    });

    return withMetadataPlatformKeys(
      {
        title: game.name || undefined,
        imageUrl: cover?.url || background?.url,
        attachments: attachments.length > 0 ? attachments : undefined,
        platformKey: platformKey || undefined,
      },
      platformKey,
    );
  } catch (error) {
    steamGridDBLog.error(
      `Error fetching artwork for "${name}": ${
        error instanceof Error ? error.message : error
      }`,
    );
    return null;
  }
}

export async function pingSteamGridDB() {
  const start = Date.now();
  if (!getSteamGridDbApiKey()) {
    return { ok: false, latency: null, error: "STEAMGRIDDB_API_KEY missing" };
  }

  try {
    await fetchSteamGridDbJson<SteamGridDbGame[]>("/search/autocomplete/Hades");
    return { ok: true, latency: Date.now() - start, error: null };
  } catch (error) {
    return {
      ok: false,
      latency: Date.now() - start,
      error: error instanceof Error ? error.message : "SteamGridDB unreachable",
    };
  }
}
