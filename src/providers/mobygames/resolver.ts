import type { MetadataResult } from "@/types/metadataProvider";

import {
  fetchMobyGamesCovers,
  fetchMobyGamesGamePlatform,
  fetchMobyGamesPlatforms,
  fetchMobyGamesScreenshots,
  getMobyGamesApiKey,
  searchMobyGamesByTitle,
} from "./fetch";
import {
  mapMobyGamesGame,
  matchMobyGamesPlatform,
  pickBestMobyGamesGame,
} from "./parse";

/**
 * Titre (+ plateforme) → fiche MobyGames. Quatre appels au plus quand la
 * plateforme est connue (recherche, fiche plateforme, jaquettes, captures),
 * deux sinon. Sans clé : `null`, aucun appel.
 */
export async function fetchFromMobyGames(
  name: string,
  platform?: string | null,
): Promise<MetadataResult | null> {
  if (!getMobyGamesApiKey() || !name.trim()) return null;

  const requestedPlatform = platform?.trim()
    ? matchMobyGamesPlatform(await fetchMobyGamesPlatforms(), platform)
    : null;

  let games = await searchMobyGamesByTitle(
    name,
    requestedPlatform?.platform_id,
  );
  if (games.length === 0 && requestedPlatform) {
    // Le filtre plateforme peut vider la liste à tort : on retente sans.
    games = await searchMobyGamesByTitle(name);
  }
  const game = pickBestMobyGamesGame(games, name, requestedPlatform);
  if (!game) return null;

  const gamePlatform =
    (requestedPlatform &&
      game.platforms?.find(
        (entry) => entry.platform_id === requestedPlatform.platform_id,
      )) ||
    (game.platforms?.length === 1 ? game.platforms[0] : null);

  const [platformDetails, coverGroups, screenshots] = gamePlatform
    ? await Promise.all([
        fetchMobyGamesGamePlatform(game.game_id, gamePlatform.platform_id),
        fetchMobyGamesCovers(game.game_id, gamePlatform.platform_id),
        fetchMobyGamesScreenshots(game.game_id, gamePlatform.platform_id),
      ])
    : [null, [], []];

  return mapMobyGamesGame({
    game,
    platform: platformDetails,
    coverGroups,
    screenshots,
    platformMatched:
      requestedPlatform != null &&
      gamePlatform?.platform_id === requestedPlatform.platform_id,
    observedAt: new Date().toISOString(),
  });
}
