import { detectPlatformKey } from "@/core/identify/query";
import type { MetadataResult } from "@/types/metadataProvider";

import {
  fetchMobyGamesCovers,
  fetchMobyGamesGameDetail,
  fetchMobyGamesScreenshots,
  searchMobyGamesByTitle,
  type MobyGamesGame,
  type MobyGamesGamePlatform,
} from "./fetch";
import {
  mapMobyGamesGame,
  MIN_MOBYGAMES_TITLE_SCORE,
  scoreMobyGamesTitle,
} from "./parse";

function platformKey(platform?: string | null): string | null {
  return platform ? detectPlatformKey(platform) : null;
}

function pickBestMobyGamesGame(
  games: readonly MobyGamesGame[],
  requestedTitle: string,
  requestedPlatform?: string | null,
): MobyGamesGame | null {
  const wantedPlatform = platformKey(requestedPlatform);
  let best: { game: MobyGamesGame; score: number } | null = null;

  for (const game of games) {
    const titleScore = scoreMobyGamesTitle(requestedTitle, game);
    if (titleScore < MIN_MOBYGAMES_TITLE_SCORE) continue;

    const platformMatch =
      wantedPlatform != null &&
      game.platforms?.some(
        (entry) => platformKey(entry.platform_name) === wantedPlatform,
      );
    const score = titleScore + (platformMatch ? 0.2 : 0);
    if (!best || score > best.score) best = { game, score };
  }

  return best?.game ?? null;
}

function platformForMatch(
  candidate: MobyGamesGame,
  detailPlatform: MobyGamesGamePlatform | null,
  requestedPlatform?: string | null,
): {
  platform: MobyGamesGamePlatform | null;
  matched: boolean;
  mismatch: boolean;
} {
  const wantedPlatform = platformKey(requestedPlatform);
  if (!wantedPlatform) {
    return { platform: detailPlatform, matched: false, mismatch: false };
  }

  const matchingPlatform = (candidate.platforms ?? []).find(
    (entry) => platformKey(entry.platform_name) === wantedPlatform,
  );
  if (matchingPlatform) {
    const detailMatches =
      platformKey(detailPlatform?.platform_name) === wantedPlatform;
    return {
      platform: {
        game_id: candidate.game_id,
        platform_id: matchingPlatform.platform_id,
        platform_name: matchingPlatform.platform_name,
        first_release_date:
          (detailMatches ? detailPlatform?.first_release_date : undefined) ??
          matchingPlatform.first_release_date,
        attributes: detailMatches ? detailPlatform?.attributes : undefined,
        releases: detailMatches ? detailPlatform?.releases : undefined,
      },
      matched: true,
      mismatch: false,
    };
  }

  if (
    detailPlatform &&
    platformKey(detailPlatform.platform_name) === wantedPlatform
  ) {
    return { platform: detailPlatform, matched: true, mismatch: false };
  }

  const knownPlatform =
    detailPlatform?.platform_name ?? candidate.platforms?.[0]?.platform_name;
  return {
    platform: null,
    matched: false,
    mismatch: Boolean(knownPlatform),
  };
}

export async function fetchFromMobyGames(
  name: string,
  platform?: string | null,
): Promise<MetadataResult | null> {
  const query = name.trim();
  if (!query) return null;

  const candidates = await searchMobyGamesByTitle(query);
  const candidate = pickBestMobyGamesGame(candidates, query, platform);
  if (!candidate) return null;

  const detail = await fetchMobyGamesGameDetail(candidate);
  const game = detail?.game ?? candidate;
  const selectedPlatform = platformForMatch(
    candidate,
    detail?.platform ?? null,
    platform,
  );
  if (selectedPlatform.mismatch) return null;

  const galleryPlatform =
    selectedPlatform.platform?.platform_name ??
    detail?.platform?.platform_name ??
    candidate.platforms?.[0]?.platform_name;
  const galleryPlatformKey = platformKey(galleryPlatform);
  const coverGroups = (await fetchMobyGamesCovers(game)).filter(
    (group) =>
      !galleryPlatformKey ||
      !group.platform_name ||
      platformKey(group.platform_name) === galleryPlatformKey,
  );
  const screenshots = (await fetchMobyGamesScreenshots(game)).filter(
    (screenshot) =>
      !galleryPlatformKey ||
      !screenshot.platforms?.length ||
      screenshot.platforms.some(
        (screenshotPlatform) =>
          platformKey(screenshotPlatform) === galleryPlatformKey,
      ),
  );

  return mapMobyGamesGame({
    game,
    platform: selectedPlatform.platform,
    coverGroups,
    screenshots,
    platformMatched: selectedPlatform.matched,
    observedAt: new Date().toISOString(),
  });
}
