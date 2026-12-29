import { mkdtempSync, rmSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { fileMtimeMs, sqliteMtimeMs } from "@/lib/fs/dirs";
import { createDragonBallCatalogueBrowse } from "@/providers/dragonball/catalogueBrowse";

/*
  Une Sync écrit d'abord dans `catalog.sqlite-wal` : la date du fichier
  principal ne bouge qu'au report du journal, parfois des heures plus tard.
*/
describe("sqliteMtimeMs", () => {
  let dir: string;
  let file: string;
  let db: DatabaseSync;
  const writeInWal = () => {
    db.exec("INSERT INTO prints VALUES ('neuf')");
    const later = new Date(Date.now() + 60_000);
    utimesSync(`${file}-wal`, later, later);
  };

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), "sqlite-mtime-"));
    file = path.join(dir, "catalog.sqlite");
    db = new DatabaseSync(file);
    db.exec("PRAGMA journal_mode = WAL; CREATE TABLE prints (print_key TEXT)");
  });
  afterEach(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it("suit une écriture restée dans le journal", () => {
    const [before, main] = [sqliteMtimeMs(file), fileMtimeMs(file)];
    writeInWal();
    expect(fileMtimeMs(file)).toBe(main);
    expect(sqliteMtimeMs(file)).toBeGreaterThan(before);
  });

  it("vaut 0 sans fichier", () => {
    expect(sqliteMtimeMs(path.join(dir, "absent.sqlite"))).toBe(0);
  });

  it("fait relire la liste d'un catalogue après une Sync", () => {
    let name = "Ancien";
    const browse = createDragonBallCatalogueBrowse({
      packId: "dragonball/heroes",
      languages: ["ja"],
      defaultLanguage: "ja",
      dbPath: () => file,
      localArt: () => null,
      listLanguage: () => [
        {
          printKey: "dbh:a-1",
          setCode: "a",
          number: "1",
          grouping: null,
          cardType: "",
          lang: "ja",
          fullName: name,
        } as never,
      ],
      listPage: () => ({ rows: [], total: 0 }),
    });
    expect(browse.buildRows()[0]?.name).toBe("Ancien");
    name = "Neuf";
    writeInWal();
    expect(browse.buildRows()[0]?.name).toBe("Neuf");
  });
});
