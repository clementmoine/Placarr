import type { DatabaseSync } from "node:sqlite";

import type { MetadataFact, MetadataResult } from "@/types/metadataProvider";

import { buildLaunchBoxAttachments, pickLaunchBoxCoverUrl } from "./images";
import { stripLegalMarkSymbols } from "@/core/enrich/search/query";
import { detectVideoGamePlatformKey } from "@/core/identify/platforms/platforms";
import { withMetadataPlatformKeys } from "@/core/enrich/media/platformKeyStamp";
import { ensureLaunchBoxIndex } from "./indexStore";
import {
  decodeLaunchBoxTitle,
  minimumLaunchBoxMatchScore,
  minimumLaunchBoxPlatformMatchScore,
  scoreLaunchBoxTitleMatch,
} from "./matchScore";
import {
  platformMatchesLaunchBoxEntry,
  resolveLaunchBoxPlatformNames,
} from "./platformMap";
import type {
  LaunchBoxAlternateNameRecord,
  LaunchBoxGameRecord,
  LaunchBoxImageRecord,
} from "./parse";
import { foldDiacritics, textMatchKey } from "@/lib/text/fold";
import { retryWithWikipediaTitleAlias } from "@/providers/shared/wikipediaTitleAliases";
import { createLog } from "@/lib/log";

const launchBoxLog = createLog("LaunchBox");

const LAUNCHBOX_STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "at",
  "de",
  "des",
  "du",
  "for",
  "in",
  "la",
  "le",
  "les",
  "of",
  "on",
  "or",
  "the",
  "to",
  "un",
  "une",
  "vs",
]);

export function tokenizeLaunchBoxQuery(name: string): string[] {
  return foldDiacritics(name)
    .toLowerCase()
    .replace(/[\u0027\u0060\u00B4\u2018\u2019\u201B\u2032]/g, " ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .map((token) => token.trim())
    .filter(
      (token) =>
        token.length > 0 &&
        (token.length > 1 || /^\d+$/.test(token)) &&
        !LAUNCHBOX_STOP_WORDS.has(token),
    );
}

function ftsPrefixToken(token: string): string | null {
  const safe = token.replace(/[^a-z0-9]/g, "");
  return safe ? `${safe}*` : null;
}

const LAUNCHBOX_MARKETING_QUERY_TOKENS = new Set([
  "anniversary",
  "bundle",
  "collector",
  "collectors",
  "complete",
  "definitive",
  "deluxe",
  "director",
  "directors",
  "edition",
  "goty",
  "gold",
  "limited",
  "platinum",
  "premium",
  "remaster",
  "remastered",
  "special",
  "standard",
  "ultimate",
]);

export function stripLaunchBoxMarketingTokens(tokens: string[]): string[] {
  return tokens.filter((token) => !LAUNCHBOX_MARKETING_QUERY_TOKENS.has(token));
}

/**
 * Titres courts : chaque paire de mots voisins aussi écrite collée. LaunchBox
 * indexe « MySims » quand on cherche « My Sims » ; l'index plein texte ne
 * rapproche pas deux mots d'un seul. Limité aux titres de 2–3 mots pour tenir
 * le budget de requêtes.
 */
function joinedPairTokenSets(tokens: string[]): string[][] {
  if (tokens.length < 2 || tokens.length > 3) return [];
  const sets: string[][] = [];
  for (let i = 0; i < tokens.length - 1; i++) {
    sets.push([
      ...tokens.slice(0, i),
      tokens[i] + tokens[i + 1],
      ...tokens.slice(i + 2),
    ]);
  }
  return sets;
}

/** Full title tokens plus a marketing-stripped variant for edition-heavy queries. */
export function buildLaunchBoxSearchTokenSets(name: string): string[][] {
  const tokens = tokenizeLaunchBoxQuery(name);
  if (tokens.length === 0) return [];

  const stripped = stripLaunchBoxMarketingTokens(tokens);
  if (
    stripped.length >= 2 &&
    stripped.length < tokens.length &&
    stripped.join(" ") !== tokens.join(" ")
  ) {
    return [tokens, stripped];
  }

  return [tokens, ...joinedPairTokenSets(tokens)];
}

/** Per-MATCH row cap inside `collectLaunchBoxCandidateIds`. */
export const LAUNCHBOX_FTS_MATCH_LIMIT = 200;

/**
 * Soft budget on how many FTS MATCH plans a title may expand to
 * (token-set variants × relaxation ladder). Used by the P4 bench/tests —
 * not a hard runtime abort.
 */
export const LAUNCHBOX_FTS_MATCH_PLAN_BUDGET = 20;

export function countLaunchBoxFtsMatchPlans(name: string): number {
  let plans = 0;
  for (const tokenSet of buildLaunchBoxSearchTokenSets(name)) {
    plans += buildLaunchBoxFtsQueries(tokenSet).length;
  }
  return plans;
}

export function collectLaunchBoxCandidateIds(
  db: DatabaseSync,
  name: string,
): number[] {
  const candidateIdSet = new Set<number>();
  const stmtFts = db.prepare(`
    SELECT databaseId FROM games_fts
    WHERE games_fts MATCH ?
    LIMIT ${LAUNCHBOX_FTS_MATCH_LIMIT}
  `);

  try {
    for (const tokenSet of buildLaunchBoxSearchTokenSets(name)) {
      const ftsQueries = buildLaunchBoxFtsQueries(tokenSet);
      // Union every FTS relaxation. Stopping at the first non-empty AND query
      // misses platform entries whose alternate-name index is thinner (e.g.
      // PS2 "007: Nightfire" absent from "james AND bond AND nightfire" hits
      // that only return GameCube/GBA rows with richer Bond aliases).
      for (const ftsQuery of ftsQueries) {
        const rows = stmtFts.all(ftsQuery) as { databaseId: number }[];
        for (const row of rows) {
          candidateIdSet.add(row.databaseId);
        }
      }
    }
  } catch (error) {
    launchBoxLog.error("FTS query failed", error);
  }

  return [...candidateIdSet];
}

export function buildLaunchBoxFtsQueries(tokens: string[]): string[] {
  const prefixes = tokens
    .map(ftsPrefixToken)
    .filter((token): token is string => token !== null);

  if (prefixes.length === 0) return [];
  if (prefixes.length === 1) return [prefixes[0]];

  const queries: string[] = [prefixes.join(" AND ")];

  const byLength = [...tokens].sort(
    (a, b) => b.length - a.length || a.localeCompare(b),
  );

  for (let drop = 1; drop < tokens.length - 1; drop++) {
    const relaxed = byLength
      .slice(0, tokens.length - drop)
      .map(ftsPrefixToken)
      .filter((token): token is string => token !== null)
      .join(" AND ");
    if (relaxed && !queries.includes(relaxed)) {
      queries.push(relaxed);
    }
  }

  const longest = ftsPrefixToken(byLength[0]);
  if (longest && !queries.includes(longest)) {
    queries.push(longest);
  }

  return queries;
}

function candidateNames(game: LaunchBoxGameRecord): string[] {
  return [game.name, ...game.alternateNames.map((alternate) => alternate.name)];
}

function scoreLaunchBoxCandidate(
  game: LaunchBoxGameRecord,
  requestedName: string,
  platform?: string | null,
): number {
  return candidateNames(game).reduce(
    (best, candidate) =>
      Math.max(
        best,
        scoreLaunchBoxTitleMatch(
          requestedName,
          candidate,
          platform,
          game.platform,
        ),
      ),
    0,
  );
}

function pickBestLaunchBoxGameFromPool(
  games: LaunchBoxGameRecord[],
  requestedName: string,
  platform: string | null | undefined,
  minScore: number,
): LaunchBoxGameRecord | null {
  let best: LaunchBoxGameRecord | null = null;
  let bestScore = minScore;

  for (const game of games) {
    const score = scoreLaunchBoxCandidate(game, requestedName, platform);
    if (score > bestScore) {
      bestScore = score;
      best = game;
    }
  }

  return best;
}

export function pickBestLaunchBoxGame(
  games: LaunchBoxGameRecord[],
  requestedName: string,
  platform?: string | null,
  minScore = minimumLaunchBoxMatchScore(requestedName),
): LaunchBoxGameRecord | null {
  const hasRequestedPlatform =
    resolveLaunchBoxPlatformNames(platform).length > 0;

  if (hasRequestedPlatform) {
    const platformCandidates = games.filter((game) =>
      platformMatchesLaunchBoxEntry(platform, game.platform),
    );
    if (platformCandidates.length === 0) return null;

    return pickBestLaunchBoxGameFromPool(
      platformCandidates,
      requestedName,
      platform,
      minimumLaunchBoxPlatformMatchScore(requestedName),
    );
  }

  return pickBestLaunchBoxGameFromPool(
    games,
    requestedName,
    platform,
    minScore,
  );
}

function formatReleaseDate(game: LaunchBoxGameRecord): string | undefined {
  if (game.releaseDate) {
    return game.releaseDate.split("T")[0];
  }
  if (game.releaseYear) return game.releaseYear;
  return undefined;
}

export function mapLaunchBoxGameToMetadata(
  game: LaunchBoxGameRecord,
): MetadataResult {
  const facts: MetadataFact[] = [];

  if (game.esrb) {
    facts.push({
      kind: "age-rating",
      label: "ESRB",
      value: game.esrb,
      source: "launchbox",
      confidence: 0.58,
      priority: 48,
    });
  }

  if (game.communityRating && Number.isFinite(game.communityRating)) {
    const ratingLabel =
      game.communityRatingCount && game.communityRatingCount > 0
        ? `LaunchBox (${game.communityRatingCount} votes)`
        : "LaunchBox";
    facts.push({
      kind: "rating",
      label: ratingLabel,
      value: `${game.communityRating.toFixed(1)}/5`,
      source: "launchbox",
      confidence: 0.62,
      priority: 52,
    });
  }

  if (game.genres?.length) {
    facts.push({
      kind: "genre",
      label: "Genres",
      value: game.genres.slice(0, 5).join(" • "),
      source: "launchbox",
      confidence: 0.6,
      priority: 40,
    });
  }

  if (game.developer) {
    facts.push({
      kind: "developer",
      label: "Développeur",
      value: game.developer,
      source: "launchbox",
      confidence: 0.64,
      priority: 44,
    });
  }

  if (game.maxPlayers && game.maxPlayers > 0) {
    facts.push({
      kind: "players",
      label: "Joueurs max",
      value: String(game.maxPlayers),
      source: "launchbox",
      confidence: 0.56,
      priority: 36,
    });
  }

  if (game.releaseType) {
    facts.push({
      kind: "release-type",
      label: "Statut",
      value: game.releaseType,
      source: "launchbox",
      confidence: 0.5,
      priority: 30,
    });
  }

  if (game.cooperative != null) {
    facts.push({
      kind: "cooperative",
      label: "Coop",
      value: game.cooperative ? "Oui" : "Non",
      source: "launchbox",
      confidence: 0.5,
      priority: 28,
    });
  }

  if (game.wikipediaUrl) {
    facts.push({
      kind: "link",
      label: "Wikipedia",
      value: "Wikipedia",
      url: game.wikipediaUrl,
      source: "launchbox",
      confidence: 0.55,
      priority: 34,
    });
  }

  if (game.videoUrl) {
    facts.push({
      kind: "video",
      label: "Vidéo",
      value: "Bande-annonce",
      url: game.videoUrl,
      source: "launchbox",
      confidence: 0.52,
      priority: 32,
    });
  }

  const decodedTitle = decodeLaunchBoxTitle(game.name);
  const aliases = Array.from(
    new Set(
      game.alternateNames
        .map((alternate) => decodeLaunchBoxTitle(alternate.name))
        .filter(Boolean),
    ),
  ).filter(
    (alias) => alias.toLowerCase().trim() !== decodedTitle.toLowerCase().trim(),
  );

  const regionalTitles = game.alternateNames
    .map((alternate) => ({
      region: alternate.region,
      text: decodeLaunchBoxTitle(alternate.name),
    }))
    .filter(
      (entry) =>
        entry.text.toLowerCase().trim() !== decodedTitle.toLowerCase().trim(),
    );

  const attachments = buildLaunchBoxAttachments(game.images);
  const imageUrl = pickLaunchBoxCoverUrl(game.images);

  return withMetadataPlatformKeys({
    title: decodedTitle,
    platformKey: detectVideoGamePlatformKey(game.platform) || undefined,
    description: game.overview,
    releaseDate: formatReleaseDate(game),
    imageUrl,
    publishers: game.publisher
      ? [{ name: decodeLaunchBoxTitle(game.publisher) }]
      : undefined,
    attachments: attachments.length > 0 ? attachments : undefined,
    aliases: aliases.length > 0 ? aliases : undefined,
    regionalTitles: regionalTitles.length > 0 ? regionalTitles : undefined,
    facts: facts.length > 0 ? facts : undefined,
    externalIds: { launchbox: String(game.databaseId) },
  });
}

function hydrateLaunchBoxGame(
  row: Record<string, unknown>,
  alternateNames: LaunchBoxAlternateNameRecord[],
  images: LaunchBoxImageRecord[],
): LaunchBoxGameRecord {
  return {
    databaseId: Number(row.databaseId),
    name: String(row.name),
    platform: String(row.platform),
    overview: row.overview ? String(row.overview) : undefined,
    releaseDate: row.releaseDate ? String(row.releaseDate) : undefined,
    releaseYear: row.releaseYear ? String(row.releaseYear) : undefined,
    developer: row.developer ? String(row.developer) : undefined,
    publisher: row.publisher ? String(row.publisher) : undefined,
    genres: row.genres ? JSON.parse(String(row.genres)) : undefined,
    esrb: row.esrb ? String(row.esrb) : undefined,
    communityRating:
      row.communityRating != null ? Number(row.communityRating) : undefined,
    communityRatingCount:
      row.communityRatingCount != null
        ? Number(row.communityRatingCount)
        : undefined,
    maxPlayers: row.maxPlayers != null ? Number(row.maxPlayers) : undefined,
    releaseType: row.releaseType ? String(row.releaseType) : undefined,
    cooperative:
      row.cooperative == null ? undefined : Number(row.cooperative) === 1,
    videoUrl: row.videoUrl ? String(row.videoUrl) : undefined,
    wikipediaUrl: row.wikipediaUrl ? String(row.wikipediaUrl) : undefined,
    alternateNames,
    images,
  };
}

export async function fetchFromLaunchBox(
  name: string,
  platform?: string | null,
): Promise<MetadataResult | null> {
  const db = await ensureLaunchBoxIndex();
  if (!db) {
    launchBoxLog.info(
      "Index unavailable — sync LaunchBox from admin Local indexes (Metadata.zip → SQLite in data/launchbox)",
    );
    return null;
  }

  const candidateIds = collectLaunchBoxCandidateIds(db, name);
  if (candidateIds.length === 0) return null;

  const games: LaunchBoxGameRecord[] = [];
  try {
    const placeholders = candidateIds.map(() => "?").join(",");
    const stmtGames = db.prepare(`
      SELECT * FROM games WHERE databaseId IN (${placeholders})
    `);
    const dbGames = stmtGames.all(...candidateIds) as Record<string, unknown>[];

    const stmtAlts = db.prepare(`
      SELECT gameId, name, region FROM alternate_names WHERE gameId IN (${placeholders})
    `);
    const dbAlts = stmtAlts.all(...candidateIds) as {
      gameId: number;
      name: string;
      region: string | null;
    }[];

    const stmtImages = db.prepare(`
      SELECT gameId, fileName, type, region FROM game_images WHERE gameId IN (${placeholders})
    `);
    const dbImages = stmtImages.all(...candidateIds) as {
      gameId: number;
      fileName: string;
      type: string;
      region: string | null;
    }[];

    const altsMap = new Map<number, LaunchBoxAlternateNameRecord[]>();
    for (const alt of dbAlts) {
      const list = altsMap.get(alt.gameId) || [];
      list.push({
        databaseId: alt.gameId,
        name: alt.name,
        region: alt.region || undefined,
      });
      altsMap.set(alt.gameId, list);
    }

    const imagesMap = new Map<number, LaunchBoxImageRecord[]>();
    for (const image of dbImages) {
      const list = imagesMap.get(image.gameId) || [];
      list.push({
        databaseId: image.gameId,
        fileName: image.fileName,
        type: image.type,
        region: image.region || undefined,
      });
      imagesMap.set(image.gameId, list);
    }

    for (const row of dbGames) {
      const databaseId = Number(row.databaseId);
      games.push(
        hydrateLaunchBoxGame(
          row,
          altsMap.get(databaseId) || [],
          imagesMap.get(databaseId) || [],
        ),
      );
    }
  } catch (error) {
    launchBoxLog.error("Failed to retrieve candidate records", error);
    return null;
  }

  const match = pickBestLaunchBoxGame(games, name, platform);
  if (!match) return null;

  return mapLaunchBoxGameToMetadata(match);
}

export async function fetchFromLaunchBoxWithLookupQueries(
  name: string,
  platform?: string | null,
  lookupQueries: string[] = [],
  signal?: AbortSignal,
): Promise<MetadataResult | null> {
  const seen = new Set<string>();
  for (const query of [name, ...lookupQueries]) {
    const cleanQuery =
      stripLegalMarkSymbols(query.replace(/\s+/g, " ").trim()) ||
      query.replace(/\s+/g, " ").trim();
    const key = cleanQuery.toLowerCase();
    if (!cleanQuery || seen.has(key)) continue;
    seen.add(key);

    const metadata = await fetchFromLaunchBox(cleanQuery, platform);
    if (metadata) return metadata;
  }
  return retryWithWikipediaTitleAlias<MetadataResult | null>(
    name,
    null,
    (result) => result !== null,
    async ({ english, original }) => {
      if (seen.has(english.toLowerCase())) return null;
      const metadata = await fetchFromLaunchBox(english, platform);
      if (!metadata) return null;

      // A linked title establishes identity only if LaunchBox returns that title or alias.
      const englishKey = textMatchKey(english);
      if (
        ![metadata.title, ...(metadata.aliases ?? [])].some(
          (title) => textMatchKey(title) === englishKey,
        )
      )
        return null;

      return {
        ...metadata,
        aliases: [...new Set([...(metadata.aliases ?? []), original])],
      };
    },
    { exact: true, signal },
  );
}
