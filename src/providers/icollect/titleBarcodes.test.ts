import { DatabaseSync } from "node:sqlite";

import { describe, expect, it } from "vitest";

import { searchICollectBarcodeCandidates } from "./titleBarcodes";

function dbWith(
  rows: Array<{
    id: string;
    title: string;
    barcode: string;
    platform?: string;
  }>,
) {
  const db = new DatabaseSync(":memory:");
  db.exec(
    "CREATE TABLE item_metadata (item_id TEXT PRIMARY KEY, payload TEXT NOT NULL, fetched_at INTEGER NOT NULL)",
  );
  const insert = db.prepare(
    "INSERT INTO item_metadata (item_id, payload, fetched_at) VALUES (?, ?, 0)",
  );
  for (const row of rows) {
    insert.run(
      row.id,
      JSON.stringify({
        itemId: row.id,
        itemUrl: `https://www.icollecteverything.com/db/item/videogame/${row.id}/`,
        title: row.title,
        barcode: row.barcode,
        platform: row.platform ?? null,
      }),
    );
  }
  return db;
}

describe("searchICollectBarcodeCandidates", () => {
  const db = dbWith([
    // Titres réels de l'index (bruités).
    {
      id: "1485622",
      title:
        "Nintendo DS;Nintendo DS Alexandra Ledermann 2 - Mon Aventure Au VideoGames",
      barcode: "3307210264183",
    },
    {
      id: "1",
      title: "Alexandra Ledermann L’ecole Des Champions",
      barcode: "3307210227553",
    },
    { id: "2", title: "Hotel Giant DS", barcode: "612561900295" },
    { id: "3", title: "Hotel Giant (Game Only)", barcode: "3760137145179" },
    { id: "4", title: "Hotel Giant 2", barcode: "3760137145124" },
    { id: "5", title: "Hotel Giant", barcode: "3499550236200", platform: "PC" },
  ]);

  it("propose les codes des titres alignés, avec leur fiche", () => {
    const candidates = searchICollectBarcodeCandidates(
      db,
      "Alexandra Ledermann 2",
      "Nintendo DS",
    );
    expect(candidates.map((candidate) => candidate.barcode)).toEqual([
      "3307210264183",
    ]);
    expect(candidates[0].url).toBe(
      "https://www.icollecteverything.com/db/item/videogame/1485622/",
    );
  });

  it("écarte une autre plateforme et un autre épisode", () => {
    const codes = searchICollectBarcodeCandidates(
      db,
      "Hotel Giant DS",
      "Nintendo DS",
    ).map((candidate) => candidate.barcode);
    expect(codes).not.toContain("3499550236200");
    expect(codes).not.toContain("3760137145124");
    expect(codes).toContain("612561900295");
  });
});
