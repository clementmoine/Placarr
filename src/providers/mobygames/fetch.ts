import { load, type CheerioAPI } from "cheerio";

import { isAbortError } from "@/lib/http/abort";
import {
  circuitAllowsRequest,
  circuitRetryAfterMs,
  recordCircuitFailure,
  recordCircuitSuccess,
} from "@/lib/http/circuitBreaker";
import { httpGet } from "@/lib/http/httpClient";
import { isChallengePage } from "@/lib/http/challengeSolver";
import { fetchGetWithFlareFallback } from "@/lib/http/scrapeFetch";
import {
  elementLine,
  metaContent,
  schemaOfType,
} from "@/providers/shared/jsonLdHtml";
import { htmlToLine as stripHtml } from "@/lib/text/html";
import { createLog } from "@/lib/log";

const mobyGamesLog = createLog("MobyGames");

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
  platform_name?: string | null;
  covers?: MobyGamesCover[] | null;
};

export type MobyGamesGameDetail = {
  game: MobyGamesGame;
  platform: MobyGamesGamePlatform | null;
};

const MOBYGAMES_BASE_URL = "https://www.mobygames.com";
const MOBYGAMES_MIN_INTERVAL_MS = 1_100;
const MOBYGAMES_REQUEST_TIMEOUT_MS = 45_000;
const SEARCH_CACHE_TTL_MS = 30 * 60 * 1000;
const DETAIL_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const GALLERY_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const RATE_LIMIT_CIRCUIT_KEY = "mobygames:rate-limit";

const MOBYGAMES_HEADERS = {
  Accept: "text/html,application/xhtml+xml",
};

function mobyGamesUrl(value: string, expectedGameId?: number): string | null {
  try {
    const url = new URL(value, MOBYGAMES_BASE_URL);
    if (
      url.protocol !== "https:" ||
      !["mobygames.com", "www.mobygames.com"].includes(url.hostname)
    ) {
      return null;
    }

    const gameId = url.pathname.match(/^\/game\/(\d+)(?:\/|$)/)?.[1];
    if (!gameId || (expectedGameId && Number(gameId) !== expectedGameId)) {
      return null;
    }

    return url.toString();
  } catch {
    return null;
  }
}

function mobyGamesImageUrl(value?: string): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value, MOBYGAMES_BASE_URL);
    if (
      !["mobygames.com", "www.mobygames.com", "cdn.mobygames.com"].includes(
        url.hostname,
      )
    ) {
      return undefined;
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") {
      return undefined;
    }
    url.protocol = "https:";
    return url.toString();
  } catch {
    return undefined;
  }
}

async function fetchMobyGamesHtml(
  url: string,
  cacheTtlMs: number,
): Promise<string | null> {
  if (!circuitAllowsRequest(RATE_LIMIT_CIRCUIT_KEY)) {
    const retrySeconds = Math.ceil(
      circuitRetryAfterMs(RATE_LIMIT_CIRCUIT_KEY) / 1000,
    );
    mobyGamesLog.warn(`Rate-limited; lookup paused for ${retrySeconds}s`);
    return null;
  }

  let directResponse: { status: number; data: string };
  try {
    directResponse = await httpGet<string>(url, {
      headers: MOBYGAMES_HEADERS,
      timeout: MOBYGAMES_REQUEST_TIMEOUT_MS,
      hostProfile: "scrape",
      minIntervalMs: MOBYGAMES_MIN_INTERVAL_MS,
      cacheTtlMs,
      challengeFallback: false,
      validateStatus: () => true,
    });
  } catch (error) {
    if (isAbortError(error)) throw error;
    mobyGamesLog.warn(
      `Request failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    return null;
  }

  if (directResponse.status === 429) {
    recordCircuitFailure(RATE_LIMIT_CIRCUIT_KEY);
    mobyGamesLog.warn("HTTP 429; lookup paused by the rate-limit circuit");
    return null;
  }

  const needsChallengeSolver =
    directResponse.status === 403 || isChallengePage(directResponse.data);
  if (!needsChallengeSolver) {
    if (directResponse.status === 503) {
      recordCircuitFailure(RATE_LIMIT_CIRCUIT_KEY);
    } else {
      recordCircuitSuccess(RATE_LIMIT_CIRCUIT_KEY);
    }

    if (
      directResponse.status >= 200 &&
      directResponse.status < 400 &&
      typeof directResponse.data === "string"
    ) {
      return directResponse.data;
    }

    mobyGamesLog.warn(`Page unavailable (HTTP ${directResponse.status})`);
    return null;
  }

  const solvedResponse = await fetchGetWithFlareFallback(url, {
    headers: MOBYGAMES_HEADERS,
    timeout: MOBYGAMES_REQUEST_TIMEOUT_MS,
    minIntervalMs: MOBYGAMES_MIN_INTERVAL_MS,
    skipDirect: true,
    validateStatus: () => true,
  });
  if (
    solvedResponse.status < 200 ||
    solvedResponse.status >= 400 ||
    typeof solvedResponse.data !== "string" ||
    isChallengePage(solvedResponse.data)
  ) {
    recordCircuitFailure(RATE_LIMIT_CIRCUIT_KEY);
    mobyGamesLog.warn("Cloudflare challenge was not resolved");
    return null;
  }

  recordCircuitSuccess(RATE_LIMIT_CIRCUIT_KEY);
  return solvedResponse.data;
}

type Node = ReturnType<CheerioAPI>;

/** Les `<small>` d'une ligne qui ne sont dans aucun autre `<small>`. */
function topLevelSmalls($: CheerioAPI, row: Node): Node[] {
  return row
    .find("small")
    .filter((_, element) => $(element).parents("small").length === 0)
    .toArray()
    .map((element) => $(element));
}

function parseSearchPlatform(smalls: Node[]): MobyGamesPlatformRef[] {
  const platformBlock = smalls.at(-1);
  if (!platformBlock) return [];

  return (elementLine(platformBlock) ?? "").split(",").flatMap((label) => {
    const year = label.match(/\((\d{4})\)\s*$/)?.[1];
    const platform_name = label.replace(/\s*\(\d{4}\)\s*$/, "").trim();
    return platform_name
      ? [
          {
            platform_id: 0,
            platform_name,
            first_release_date: year ?? null,
          },
        ]
      : [];
  });
}

function parseSearchAliases(smalls: Node[]): { title: string }[] {
  const aka = smalls
    .map((block) => block.html() ?? "")
    .find((block) => /\bAKA:/i.test(block));
  if (!aka) return [];
  return [
    ...new Set(
      stripHtml(aka.replace(/^.*?\bAKA:\s*/i, ""))
        .split(",")
        .map((title) => title.trim())
        .filter(Boolean),
    ),
  ].map((title) => ({ title }));
}

export function parseMobyGamesSearchPage(html: string): MobyGamesGame[] {
  const $ = load(html);
  const games: MobyGamesGame[] = [];

  for (const element of $('tr[data-track-target-type="game"]')) {
    const row = $(element);
    const title = elementLine(row.find("b > a").first()) ?? "";
    if (!title) continue;

    const idFromRow = Number(row.attr("data-track-target-id"));
    const gameUrl = row
      .find("a[href]")
      .toArray()
      .map((anchor) =>
        mobyGamesUrl($(anchor).attr("href")!, idFromRow || undefined),
      )
      .find((href): href is string => Boolean(href));
    const gameId =
      idFromRow ||
      Number(
        gameUrl?.match(/^https:\/\/www\.mobygames\.com\/game\/(\d+)\//)?.[1],
      );
    if (!gameUrl || !Number.isSafeInteger(gameId) || gameId <= 0) continue;

    const image = mobyGamesImageUrl(row.find("img").first().attr("src"));
    const smalls = topLevelSmalls($, row);

    games.push({
      game_id: gameId,
      title,
      moby_url: gameUrl,
      alternate_titles: parseSearchAliases(smalls),
      platforms: parseSearchPlatform(smalls),
      sample_cover: image ? { image, thumbnail_image: image } : undefined,
    });
  }

  return games;
}

function stringValues(value: unknown): string[] {
  const values = Array.isArray(value) ? value : [value];
  return values.flatMap((entry) => {
    if (typeof entry === "string") return [entry.trim()].filter(Boolean);
    if (entry && typeof entry === "object") {
      const name = (entry as Record<string, unknown>).name;
      return typeof name === "string" ? [name.trim()].filter(Boolean) : [];
    }
    return [];
  });
}

/** Le `<dd>` qui suit le premier `<dt>` dont le libellé répond à `label`. */
function definitionAfter($: CheerioAPI, label: RegExp): Node {
  return $("dt")
    .filter((_, element) => label.test($(element).text().trim()))
    .first()
    .next("dd");
}

function linkLines($: CheerioAPI, block: Node): string[] {
  return block
    .find("a")
    .toArray()
    .map((anchor) => elementLine($(anchor)) ?? "")
    .filter(Boolean);
}

function extractCompanyNames(
  $: CheerioAPI,
  label: "Developers" | "Publishers",
): string[] {
  return [
    ...new Set(linkLines($, definitionAfter($, new RegExp(`^${label}$`, "i")))),
  ];
}

function extractNumberOfPlayers($: CheerioAPI): string[] {
  return linkLines($, definitionAfter($, /^Number of (?:Offline )?Players$/i));
}

export function parseMobyGamesDetailPage(
  html: string,
  expectedGameId: number,
): MobyGamesGameDetail | null {
  const $ = load(html);
  const schema = schemaOfType($, ["videogame"]);
  if (!schema) return null;

  const canonical =
    metaContent(html, "og:url") ??
    (typeof schema.url === "string" ? schema.url : undefined);
  const gameUrl = canonical ? mobyGamesUrl(canonical, expectedGameId) : null;
  const title = typeof schema.name === "string" ? schema.name.trim() : "";
  if (!gameUrl || !title) return null;

  const platformName = stringValues(schema.gamePlatform)[0];
  const publisherNames = [
    ...new Set([
      ...extractCompanyNames($, "Publishers"),
      ...stringValues(schema.publisher),
    ]),
  ];
  const developerNames = extractCompanyNames($, "Developers");
  const companies: MobyGamesCompany[] = [
    ...publisherNames.map((company_name) => ({
      company_id: 0,
      company_name,
      role: "published by",
    })),
    ...developerNames.map((company_name) => ({
      company_id: 0,
      company_name,
      role: "developed by",
    })),
  ];

  const rawGenres = stringValues(schema.genre);
  const genres = rawGenres.map((genre_name, index) => ({
    genre_category: "basic genres",
    genre_id: index,
    genre_name,
  }));
  const alternateTitles = stringValues(schema.alternateName)
    .filter((value) => value !== title)
    .map((alternateTitle) => ({ title: alternateTitle }));
  const releaseDate =
    typeof schema.datePublished === "string"
      ? schema.datePublished.trim()
      : undefined;
  const image = mobyGamesImageUrl(stringValues(schema.image)[0]);
  const scoreText = elementLine($("div.mobyscore").first());
  const score = scoreText ? Number(scoreText) : Number.NaN;
  const description =
    metaContent(html, "description") ?? metaContent(html, "og:description");
  const game: MobyGamesGame = {
    game_id: expectedGameId,
    title,
    moby_url: gameUrl,
    description,
    alternate_titles: alternateTitles,
    genres,
    moby_score: Number.isFinite(score) && score > 0 ? score : undefined,
    platforms: platformName
      ? [
          {
            platform_id: 0,
            platform_name: platformName,
            first_release_date: releaseDate,
          },
        ]
      : [],
    sample_cover: image ? { image } : undefined,
  };

  const players = extractNumberOfPlayers($);
  const platform: MobyGamesGamePlatform | null = platformName
    ? {
        game_id: expectedGameId,
        platform_id: 0,
        platform_name: platformName,
        first_release_date: releaseDate,
        attributes: players.map((attribute_name) => ({
          attribute_category_name: "Number of Players",
          attribute_name,
        })),
        releases: [{ companies }],
      }
    : null;

  return { game, platform };
}

/** Image d'une `<figure>` : URL MobyGames et dimensions déclarées. */
function figureImage(figure: Node) {
  const img = figure.find("img").first();
  const image = mobyGamesImageUrl(img.attr("src"));
  const dimension = (name: "width" | "height") =>
    Number(img.attr(name)) || undefined;
  return image
    ? { image, width: dimension("width"), height: dimension("height") }
    : null;
}

export function parseMobyGamesCoverPage(html: string): MobyGamesCoverGroup[] {
  const $ = load(html);
  const groups: MobyGamesCoverGroup[] = [];

  for (const element of $("section")) {
    const section = $(element);
    const countryCell = section
      .find("td")
      .filter((_, cell) => $(cell).text().trim() === "Country:")
      .first()
      .next("td");
    const countries = countryCell
      .find("li")
      .toArray()
      .map((item) => elementLine($(item)) ?? "")
      .filter(Boolean);
    const covers: MobyGamesCover[] = [];

    for (const figureElement of section.find("figure")) {
      const figure = $(figureElement);
      const found = figureImage(figure);
      if (!found) continue;
      covers.push({
        image: found.image,
        scan_of: elementLine(figure.find("figcaption").first()),
        width: found.width,
        height: found.height,
      });
    }

    if (covers.length > 0) {
      groups.push({
        countries,
        covers,
        platform_name: elementLine(section.find("h2").first()),
      });
    }
  }

  return groups;
}

export function parseMobyGamesScreenshotsPage(html: string): MobyGamesImage[] {
  const $ = load(html);
  const screenshots: MobyGamesImage[] = [];

  for (const element of $("figure")) {
    const figure = $(element);
    const href = figure.find("a").first().attr("href") ?? "";
    if (!/\/screenshots\//i.test(href)) continue;
    const found = figureImage(figure);
    if (!found) continue;

    const screenshotPath = href.match(/\/screenshots\/([^/]+)\//i)?.[1];
    screenshots.push({
      image: found.image,
      caption: elementLine(figure.find("figcaption").first()),
      platforms: screenshotPath
        ? [screenshotPath.replace(/-/g, " ")]
        : undefined,
      width: found.width,
      height: found.height,
    });
  }

  return screenshots;
}

export async function searchMobyGamesByTitle(
  title: string,
): Promise<MobyGamesGame[]> {
  const query = title.trim().slice(0, 50);
  if (!query) return [];

  const url = `${MOBYGAMES_BASE_URL}/search/?q=${encodeURIComponent(query)}`;
  const html = await fetchMobyGamesHtml(url, SEARCH_CACHE_TTL_MS);
  if (!html) return [];

  const games = parseMobyGamesSearchPage(html);
  if (games.length === 0 && /results for/i.test(html)) {
    mobyGamesLog.warn("Search page contained no parseable game rows");
  }
  return games;
}

export async function fetchMobyGamesGameDetail(
  game: MobyGamesGame,
): Promise<MobyGamesGameDetail | null> {
  const gameUrl = game.moby_url && mobyGamesUrl(game.moby_url, game.game_id);
  if (!gameUrl) return null;

  const html = await fetchMobyGamesHtml(gameUrl, DETAIL_CACHE_TTL_MS);
  return html ? parseMobyGamesDetailPage(html, game.game_id) : null;
}

export async function fetchMobyGamesCovers(
  game: MobyGamesGame,
): Promise<MobyGamesCoverGroup[]> {
  const gameUrl = game.moby_url && mobyGamesUrl(game.moby_url, game.game_id);
  if (!gameUrl) return [];

  const html = await fetchMobyGamesHtml(
    `${gameUrl.replace(/\/+$/, "")}/covers/`,
    GALLERY_CACHE_TTL_MS,
  );
  return html ? parseMobyGamesCoverPage(html) : [];
}

export async function fetchMobyGamesScreenshots(
  game: MobyGamesGame,
): Promise<MobyGamesImage[]> {
  const gameUrl = game.moby_url && mobyGamesUrl(game.moby_url, game.game_id);
  if (!gameUrl) return [];

  const html = await fetchMobyGamesHtml(
    `${gameUrl.replace(/\/+$/, "")}/screenshots/`,
    GALLERY_CACHE_TTL_MS,
  );
  return html ? parseMobyGamesScreenshotsPage(html) : [];
}
