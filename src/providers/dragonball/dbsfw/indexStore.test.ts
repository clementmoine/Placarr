/**
 * Fusion World cards-index export — multi-lang + sibling titles.
 */
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { afterEach, describe, expect, it } from "vitest";

import { exportDbsFwCardsIndexJson, writeDbsFwIndex } from "./indexStore";
import { writeDbsCgIndex } from "../dbscg/indexStore";
import { readJsonFile } from "@/lib/fs/jsonFile";

describe("exportDbsFwCardsIndexJson", () => {
  const dirs: string[] = [];
  afterEach(() => {
    while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
  });

  it("keeps EN + JA titles and fills a nameless sibling with nameSource", () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "dbsfw-index-"));
    dirs.push(dir);
    const out = path.join(dir, "cards-index.json");
    exportDbsFwCardsIndexJson(
      [{ printKey: "dbsfw:fb01-001", setCode: "fb01", number: "001" }],
      [
        {
          printKey: "dbsfw:fb01-001",
          lang: "en",
          fullName: "Son Goku",
        },
      ],
      [
        {
          printKey: "dbsfw:fb01-001",
          lang: "en",
          imageUrl: "https://example.test/en.webp",
        },
        {
          printKey: "dbsfw:fb01-001",
          lang: "ja",
          imageUrl: "https://example.test/ja.webp",
        },
      ],
      out,
    );
    const json = readJsonFile<{
      cards: Record<
        string,
        {
          langs: Record<
            string,
            { name?: string; nameSource?: string; artUrl?: string }
          >;
        }
      >;
    }>(out);
    const entry = json.cards["dbsfw:fb01-001"];
    expect(entry?.langs.en?.name).toBe("Son Goku");
    expect(entry?.langs.en?.artUrl).toContain("en.webp");
    expect(entry?.langs.ja?.artUrl).toContain("ja.webp");
    expect(entry?.langs.ja?.name).toBe("Son Goku");
    expect(entry?.langs.ja?.nameSource).toBe("en");
  });
});

it.each([
  { pack: "dragonball/fw", write: writeDbsFwIndex },
  { pack: "dragonball/cg", write: writeDbsCgIndex },
])(
  "rebuilds the $pack SQLite catalogue with metadata, titles and assets",
  ({ pack, write }) => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "dbs-sqlite-"));
    const dbPath = path.join(dir, "catalogue.sqlite");
    const printKey = "dbs:base-1";
    try {
      expect(
        write({
          dbPath,
          prints: [{ printKey, setCode: "base", number: "1" }],
          titles: [{ printKey, lang: "en", fullName: "Son Goku" }],
          assets: [{ printKey, lang: "en", imageUrl: "art.webp" }],
          meta: { fixture: "loaded" },
        }),
      ).toEqual({ dbPath, printCount: 1 });
      const db = new DatabaseSync(dbPath, { readOnly: true });
      try {
        expect(
          db.prepare("SELECT value FROM meta WHERE key = 'pack'").get(),
        ).toEqual({ value: pack });
        expect(
          db.prepare("SELECT value FROM meta WHERE key = 'fixture'").get(),
        ).toEqual({ value: "loaded" });
        expect(
          db
            .prepare("SELECT full_name FROM print_titles WHERE print_key = ?")
            .get(printKey),
        ).toEqual({ full_name: "Son Goku" });
        expect(
          db
            .prepare("SELECT art FROM print_assets WHERE print_key = ?")
            .get(printKey),
        ).toEqual({ art: "art.webp" });
      } finally {
        db.close();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
);
