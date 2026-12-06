import type { DatabaseSync } from "node:sqlite";

import type { ProviderCatalogPreviewPage } from "@/types/providerModule";

import { buildLaunchBoxFtsQueries, tokenizeLaunchBoxQuery } from "./resolver";
import { launchBoxImageUrl } from "./images";

export type LaunchBoxCatalogueImage = {
  databaseId: number;
  name: string;
  platform: string;
  fileName: string;
  imageUrl: string;
  type: string;
  region: string | null;
};

export type LaunchBoxCatalogueImageType = {
  type: string;
  count: number;
};

export type LaunchBoxImageCataloguePage = {
  entries: LaunchBoxCatalogueImage[];
  total: number;
  page: number;
  pages: number;
  limit: number;
  types: LaunchBoxCatalogueImageType[];
};

export function toProviderCatalogPreviewPage(
  page: LaunchBoxImageCataloguePage,
): ProviderCatalogPreviewPage {
  return {
    entries: page.entries.map((image) => ({
      id: `${image.databaseId}:${image.fileName}:${image.region ?? ""}`,
      title: image.name,
      subtitle: image.platform,
      imageUrl: image.imageUrl,
      details: [image.type, ...(image.region ? [image.region] : [])],
    })),
    total: page.total,
    page: page.page,
    pages: page.pages,
    limit: page.limit,
    filters: page.types.map(({ type, count }) => ({
      value: type,
      label: type,
      count,
    })),
  };
}

const DEFAULT_PAGE_SIZE = 48;
const MAX_PAGE_SIZE = 96;

export function listLaunchBoxImageCatalogue(
  db: DatabaseSync,
  input: {
    query?: string;
    type?: string;
    page?: number;
    limit?: number;
  },
): LaunchBoxImageCataloguePage {
  db.exec(
    "CREATE INDEX IF NOT EXISTS idx_game_images_type_gameId ON game_images(type, gameId)",
  );

  const types = db
    .prepare(
      `SELECT type, COUNT(*) AS count
       FROM game_images
       GROUP BY type
       ORDER BY type COLLATE NOCASE`,
    )
    .all() as LaunchBoxCatalogueImageType[];

  const rawQuery = input.query?.trim() ?? "";
  const ftsQuery = rawQuery
    ? (buildLaunchBoxFtsQueries(tokenizeLaunchBoxQuery(rawQuery))[0] ?? null)
    : null;
  const unsearchableQuery = rawQuery.length > 0 && ftsQuery === null;
  const type = input.type?.trim() || null;
  const requestedLimit = input.limit ?? DEFAULT_PAGE_SIZE;
  const limit = Math.min(
    MAX_PAGE_SIZE,
    Math.max(
      1,
      Number.isSafeInteger(requestedLimit) ? requestedLimit : DEFAULT_PAGE_SIZE,
    ),
  );

  if (unsearchableQuery) {
    return {
      entries: [],
      total: 0,
      page: 1,
      pages: 1,
      limit,
      types,
    };
  }

  const from = ftsQuery
    ? `FROM games_fts
       JOIN games g ON g.databaseId = CAST(games_fts.databaseId AS INTEGER)
       JOIN game_images i ON i.gameId = g.databaseId`
    : `FROM game_images i
       JOIN games g ON g.databaseId = i.gameId`;
  const filters: string[] = [];
  const parameters: (string | number)[] = [];
  if (ftsQuery) {
    filters.push("games_fts MATCH ?");
    parameters.push(ftsQuery);
  }
  if (type) {
    filters.push("i.type = ?");
    parameters.push(type);
  }
  const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";
  const count = db
    .prepare(`SELECT COUNT(*) AS total ${from} ${where}`)
    .get(...parameters) as { total: number };
  const total = count.total;
  const pages = Math.max(1, Math.ceil(total / limit));
  const requestedPageValue = input.page ?? 1;
  const requestedPage =
    Number.isSafeInteger(requestedPageValue) && requestedPageValue > 0
      ? requestedPageValue
      : 1;
  const page = Math.min(requestedPage, pages);
  const offset = (page - 1) * limit;
  const orderBy = type
    ? "i.gameId, i.fileName COLLATE NOCASE, i.region COLLATE NOCASE"
    : "i.rowid";
  const entries = db
    .prepare(
      `SELECT g.databaseId, g.name, g.platform, i.fileName, i.type, i.region
       ${from}
       ${where}
       ORDER BY ${orderBy}
       LIMIT ? OFFSET ?`,
    )
    .all(...parameters, limit, offset) as Omit<
    LaunchBoxCatalogueImage,
    "imageUrl"
  >[];

  return {
    entries: entries.map((entry) => ({
      ...entry,
      imageUrl: launchBoxImageUrl(entry.fileName),
    })),
    total,
    page,
    pages,
    limit,
    types,
  };
}
