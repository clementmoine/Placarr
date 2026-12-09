import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";
import { ensureSqliteFold } from "@/providers/shared/sqliteFold";
import { listPrintCatalogueBrowsePage } from "./printCatalogueBrowseSql";

it("paginates folded title matches and treats remote art as incomplete", () => {
  const db = new DatabaseSync(":memory:");
  try {
    ensureSqliteFold(db);
    db.exec(`
      CREATE TABLE prints (print_key TEXT, set_code TEXT, number TEXT, grouping TEXT);
      CREATE TABLE print_titles (print_key TEXT, lang TEXT, full_name TEXT, rarity TEXT);
      CREATE TABLE print_assets (print_key TEXT, lang TEXT, art TEXT, image_url TEXT);

      INSERT INTO prints VALUES ('p2', 'set', '2', NULL), ('p10', 'set', '10', 'alt');
      INSERT INTO print_titles VALUES
        ('p2', 'fr', 'Épée de Trunks', 'R'),
        ('p2', 'en', 'Sword of Trunks', 'R'),
        ('p10', 'fr', 'Épées doubles', 'SR'),
        ('p10', 'en', NULL, 'SR');
      INSERT INTO print_assets VALUES
        ('p2', 'fr', 'trunks.webp', 'https://example.test/trunks.webp'),
        ('p10', 'fr', NULL, 'https://example.test/duo.webp'),
        ('p10', 'en', 'duo-en.webp', NULL);
    `);
    const frenchSearch = { langs: ["FR", "fr"], q: "epee", limit: 1 };
    expect(
      listPrintCatalogueBrowsePage(db, { ...frenchSearch, offset: 0 }),
    ).toMatchObject({
      rows: [{ printKey: "p2", imageUrl: "trunks.webp", rarity: "R" }],
      total: 2,
    });
    expect(
      listPrintCatalogueBrowsePage(db, { ...frenchSearch, offset: 1 }),
    ).toMatchObject({
      rows: [{ printKey: "p10", imageUrl: "https://example.test/duo.webp" }],
      total: 2,
    });

    const allLanguages = { langs: ["en", "fr"], offset: 0, limit: 20 };
    expect(
      listPrintCatalogueBrowsePage(db, {
        ...allLanguages,
        incompleteOnly: true,
      }),
    ).toMatchObject({
      rows: [
        { printKey: "p2", lang: "en" },
        { printKey: "p10", lang: "en" },
        { printKey: "p10", lang: "fr" },
      ],
      total: 3,
    });
    expect(
      listPrintCatalogueBrowsePage(db, {
        ...allLanguages,
        missingArtOnly: true,
        missingNameOnly: true,
      }),
    ).toEqual({ rows: [], total: 0 });

    db.exec("ALTER TABLE print_titles DROP COLUMN rarity");
    expect(
      listPrintCatalogueBrowsePage(db, { ...frenchSearch, offset: 0 }),
    ).toMatchObject({
      rows: [{ printKey: "p2", imageUrl: "trunks.webp", rarity: null }],
      total: 2,
    });
  } finally {
    db.close();
  }
});
