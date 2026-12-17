import type { DatabaseSync } from "node:sqlite";
import { shelfArtImportUrl } from "@/core/catalog/shelfArtFiles";
import type { ShelfArtCatalogueEntry } from "@/types/providerModule";

import { launchBoxImageUrl } from "./images";
import { ensureLaunchBoxIndex } from "./indexStore";
import { buildLaunchBoxFtsQueries, tokenizeLaunchBoxQuery } from "./resolver";
import { retryWithWikipediaTitleAlias } from "@/providers/shared/wikipediaTitleAliases";

type LogoRow = {
  databaseId: number;
  name: string;
  platform: string;
  region: string | null;
  fileName: string;
};

function logoEntry(row: LogoRow): ShelfArtCatalogueEntry {
  const url = launchBoxImageUrl(row.fileName);
  return {
    name: row.name,
    art: {
      kind: "logo",
      label: [row.name, row.platform, row.region].filter(Boolean).join(" · "),
      tags: ["game"],
      url,
      importUrl: shelfArtImportUrl(url),
      provider: "launchbox",
      providerLabel: "LaunchBox",
      sourceUrl: `https://gamesdb.launchbox-app.com/games/details/${row.databaseId}`,
    },
  };
}

async function openRemoteShelfArtCatalogue(
  query: string,
  options: { signal?: AbortSignal } = {},
) {
  const db = await ensureLaunchBoxIndex();
  if (!db) throw new Error("LaunchBox image index unavailable");
  const catalogue = readLogoCatalogue(db, query);
  return retryWithWikipediaTitleAlias(
    query,
    catalogue,
    (result) => result.total > 0,
    ({ english }) => readLogoCatalogue(db, english),
    { signal: options.signal },
  );
}

function readLogoCatalogue(db: DatabaseSync, query: string) {
  const count = (
    db
      .prepare(
        "SELECT COUNT(*) AS count FROM game_images WHERE type = 'Clear Logo'",
      )
      .get() as { count: number }
  ).count;

  const ftsQuery = buildLaunchBoxFtsQueries(tokenizeLaunchBoxQuery(query))[0];
  if (query.trim() && !ftsQuery) return { count, total: 0, read: () => [] };

  const matchingGames = ftsQuery
    ? `FROM games_fts
       JOIN games g ON g.databaseId = CAST(games_fts.databaseId AS INTEGER)
       JOIN game_images i ON i.gameId = g.databaseId AND i.type = 'Clear Logo'
       WHERE games_fts MATCH ?`
    : `FROM game_images i
       JOIN games g ON g.databaseId = i.gameId
       WHERE i.type = 'Clear Logo'`;
  const parameters = ftsQuery ? [ftsQuery] : [];
  const total = ftsQuery
    ? (
        db
          .prepare(`SELECT COUNT(*) AS count ${matchingGames}`)
          .get(...parameters) as { count: number }
      ).count
    : count;
  const order = ftsQuery
    ? "g.communityRatingCount DESC, i.gameId, i.rowid"
    : "i.gameId, i.rowid";

  return {
    count,
    total,
    read(offset: number, limit: number) {
      const rows = db
        .prepare(
          `
        SELECT g.databaseId, g.name, g.platform, i.region, i.fileName
        ${matchingGames}
        ORDER BY ${order}
        LIMIT ? OFFSET ?
      `,
        )
        .all(...parameters, limit, offset) as LogoRow[];
      return rows.map(logoEntry);
    },
  };
}

export const launchBoxShelfArt = {
  openRemoteShelfArtCatalogue,
  async suggestShelfArt({
    shelfName,
    signal,
  }: {
    shelfName: string;
    signal?: AbortSignal;
  }) {
    const catalogue = await openRemoteShelfArtCatalogue(shelfName, { signal });
    return catalogue.read(0, 8).map(({ art }) => art);
  },
};
