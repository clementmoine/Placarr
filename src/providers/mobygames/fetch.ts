import { decode as decodeHtmlEntities } from "html-entities";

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

function stripHtml(value: string): string {
  return decodeHtmlEntities(
    value
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/\s+/g, " ")
    .trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function attributeValue(tag: string, name: string): string | undefined {
  const match = tag.match(
    new RegExp(
      `\\b${escapeRegExp(name)}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`,
      "i",
    ),
  );
  return match?.[1] ?? match?.[2] ?? match?.[3];
}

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
    console.warn(
      `[MobyGames] Rate-limited; lookup paused for ${retrySeconds}s`,
    );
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
    console.warn(
      `[MobyGames] Request failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    return null;
  }

  if (directResponse.status === 429) {
    recordCircuitFailure(RATE_LIMIT_CIRCUIT_KEY);
    console.warn(
      "[MobyGames] HTTP 429; lookup paused by the rate-limit circuit",
    );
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

    console.warn(
      `[MobyGames] Page unavailable (HTTP ${directResponse.status})`,
    );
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
    console.warn("[MobyGames] Cloudflare challenge was not resolved");
    return null;
  }

  recordCircuitSuccess(RATE_LIMIT_CIRCUIT_KEY);
  return solvedResponse.data;
}

function parseSearchPlatform(rowHtml: string): MobyGamesPlatformRef[] {
  const platformBlock = extractHtmlElementContents(rowHtml, "small").at(-1);
  if (!platformBlock) return [];

  return stripHtml(platformBlock)
    .split(",")
    .flatMap((label) => {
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

function parseSearchAliases(rowHtml: string): { title: string }[] {
  const aka = extractHtmlElementContents(rowHtml, "small").find((block) =>
    /\bAKA:/i.test(block),
  );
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

function extractHtmlElementContents(html: string, tagName: string): string[] {
  const tagPattern = new RegExp(`<\\/?${tagName}\\b[^>]*>`, "gi");
  const blocks: string[] = [];
  let depth = 0;
  let contentStart = 0;

  for (const match of html.matchAll(tagPattern)) {
    if (match[0].startsWith("</")) {
      depth -= 1;
      if (depth === 0) blocks.push(html.slice(contentStart, match.index));
      continue;
    }

    if (depth === 0) contentStart = (match.index ?? 0) + match[0].length;
    depth += 1;
  }

  return blocks;
}

export function parseMobyGamesSearchPage(html: string): MobyGamesGame[] {
  const games: MobyGamesGame[] = [];

  for (const match of html.matchAll(
    /<tr\b([^>]*data-track-target-type=["']game["'][^>]*)>([\s\S]*?)<\/tr>/gi,
  )) {
    const [, rowAttributes, rowHtml] = match;
    if (!rowAttributes || !rowHtml) continue;

    const titleMatch = rowHtml.match(
      /<b>\s*<a\b([^>]*)>([\s\S]*?)<\/a>\s*<\/b>/i,
    );
    const title = titleMatch ? stripHtml(titleMatch[2]) : "";
    if (!title) continue;

    const idFromRow = Number(
      attributeValue(rowAttributes, "data-track-target-id"),
    );
    const hrefs = [...rowHtml.matchAll(/<a\b([^>]*)>/gi)]
      .map((anchor) => attributeValue(anchor[0], "href"))
      .filter((href): href is string => Boolean(href));
    const gameUrl = hrefs
      .map((href) => mobyGamesUrl(href, idFromRow || undefined))
      .find((href): href is string => Boolean(href));
    const gameId =
      idFromRow ||
      Number(
        gameUrl?.match(/^https:\/\/www\.mobygames\.com\/game\/(\d+)\//)?.[1],
      );
    if (!gameUrl || !Number.isSafeInteger(gameId) || gameId <= 0) continue;

    const imageTag = rowHtml.match(/<img\b[^>]*>/i)?.[0];
    const image = imageTag
      ? mobyGamesImageUrl(attributeValue(imageTag, "src"))
      : undefined;

    games.push({
      game_id: gameId,
      title,
      moby_url: gameUrl,
      alternate_titles: parseSearchAliases(rowHtml),
      platforms: parseSearchPlatform(rowHtml),
      sample_cover: image ? { image, thumbnail_image: image } : undefined,
    });
  }

  return games;
}

function parseJsonLdVideoGame(html: string): Record<string, unknown> | null {
  let cursor = 0;
  while ((cursor = html.indexOf("application/ld+json", cursor)) >= 0) {
    const start = html.indexOf(">", cursor) + 1;
    const end = html.indexOf("</script>", start);
    if (start <= 0 || end <= start) return null;

    try {
      const parsed: unknown = JSON.parse(html.slice(start, end).trim());
      const entries = Array.isArray(parsed) ? parsed : [parsed];
      for (const entry of entries) {
        if (!entry || typeof entry !== "object") continue;
        const record = entry as Record<string, unknown>;
        const types = Array.isArray(record["@type"])
          ? record["@type"]
          : [record["@type"]];
        if (types.includes("VideoGame")) return record;
      }
    } catch {
      // Other JSON-LD blocks may still contain the VideoGame record.
    }

    cursor = end + "</script>".length;
  }

  return null;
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

function metaContent(html: string, key: string): string | undefined {
  for (const tag of html.matchAll(/<meta\b[^>]*>/gi)) {
    const name = attributeValue(tag[0], "name");
    const property = attributeValue(tag[0], "property");
    if (name?.toLowerCase() !== key && property?.toLowerCase() !== key) {
      continue;
    }
    const content = attributeValue(tag[0], "content")?.trim();
    if (content) return decodeHtmlEntities(content);
  }
  return undefined;
}

function extractCompanyNames(
  html: string,
  label: "Developers" | "Publishers",
): string[] {
  const escapedLabel = escapeRegExp(label);
  const block = html.match(
    new RegExp(
      `<dt\\b[^>]*>\\s*${escapedLabel}\\s*<\\/dt>\\s*<dd\\b[^>]*>([\\s\\S]*?)<\\/dd>`,
      "i",
    ),
  )?.[1];
  if (!block) return [];

  return [
    ...new Set(
      [...block.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gi)]
        .map((match) => stripHtml(match[1]))
        .filter(Boolean),
    ),
  ];
}

function extractNumberOfPlayers(html: string): string[] {
  const block = html.match(
    /<dt\b[^>]*>\s*Number of (?:Offline )?Players\s*<\/dt>\s*<dd\b[^>]*>([\s\S]*?)<\/dd>/i,
  )?.[1];
  return block
    ? [...block.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gi)]
        .map((match) => stripHtml(match[1]))
        .filter(Boolean)
    : [];
}

export function parseMobyGamesDetailPage(
  html: string,
  expectedGameId: number,
): MobyGamesGameDetail | null {
  const schema = parseJsonLdVideoGame(html);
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
      ...extractCompanyNames(html, "Publishers"),
      ...stringValues(schema.publisher),
    ]),
  ];
  const developerNames = extractCompanyNames(html, "Developers");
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
  const scoreText = html.match(
    /<div\b[^>]*class=["'][^"']*\bmobyscore\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i,
  )?.[1];
  const score = scoreText ? Number(stripHtml(scoreText)) : Number.NaN;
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

  const players = extractNumberOfPlayers(html);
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

export function parseMobyGamesCoverPage(html: string): MobyGamesCoverGroup[] {
  const groups: MobyGamesCoverGroup[] = [];

  for (const section of html.matchAll(
    /<section\b[^>]*>([\s\S]*?)<\/section>/gi,
  )) {
    const sectionHtml = section[1];
    const countryCell = sectionHtml.match(
      /<td\b[^>]*>\s*Country:\s*<\/td>\s*<td\b[^>]*>([\s\S]*?)<\/td>/i,
    )?.[1];
    const countries = countryCell
      ? [...countryCell.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)]
          .map((match) => stripHtml(match[1]))
          .filter(Boolean)
      : [];
    const covers: MobyGamesCover[] = [];

    for (const figure of sectionHtml.matchAll(
      /<figure\b[^>]*>([\s\S]*?)<\/figure>/gi,
    )) {
      const figureHtml = figure[1];
      const img = figureHtml.match(/<img\b[^>]*>/i)?.[0];
      const imageSource = img ? attributeValue(img, "src") : undefined;
      const image = imageSource ? mobyGamesImageUrl(imageSource) : undefined;
      if (!image) continue;

      const scanOf = figureHtml.match(
        /<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/i,
      )?.[1];
      const dimension = (name: "width" | "height") =>
        (img ? Number(attributeValue(img, name)) : 0) || undefined;
      covers.push({
        image,
        scan_of: scanOf ? stripHtml(scanOf) : undefined,
        width: dimension("width"),
        height: dimension("height"),
      });
    }

    const heading = sectionHtml.match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/i)?.[1];
    if (covers.length > 0) {
      groups.push({
        countries,
        covers,
        platform_name: heading ? stripHtml(heading) : undefined,
      });
    }
  }

  return groups;
}

export function parseMobyGamesScreenshotsPage(html: string): MobyGamesImage[] {
  const screenshots: MobyGamesImage[] = [];

  for (const figure of html.matchAll(/<figure\b[^>]*>([\s\S]*?)<\/figure>/gi)) {
    const figureHtml = figure[1];
    const link = figureHtml.match(/<a\b[^>]*>/i)?.[0];
    if (!link || !/\/screenshots\//i.test(attributeValue(link, "href") ?? "")) {
      continue;
    }
    const img = figureHtml.match(/<img\b[^>]*>/i)?.[0];
    const imageSource = img ? attributeValue(img, "src") : undefined;
    const image = imageSource ? mobyGamesImageUrl(imageSource) : undefined;
    if (!image) continue;

    const caption = figureHtml.match(
      /<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/i,
    )?.[1];
    const screenshotPath = attributeValue(link, "href")?.match(
      /\/screenshots\/([^/]+)\//i,
    )?.[1];
    const dimension = (name: "width" | "height") =>
      (img ? Number(attributeValue(img, name)) : 0) || undefined;
    screenshots.push({
      image,
      caption: caption ? stripHtml(caption) : undefined,
      platforms: screenshotPath
        ? [screenshotPath.replace(/-/g, " ")]
        : undefined,
      width: dimension("width"),
      height: dimension("height"),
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
    console.warn("[MobyGames] Search page contained no parseable game rows");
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
