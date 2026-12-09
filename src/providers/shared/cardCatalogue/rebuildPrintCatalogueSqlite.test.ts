import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, it, vi } from "vitest";

import { rebuildPrintCatalogueSqlite } from "./rebuildPrintCatalogueSqlite";

it("keeps the active catalogue after a failed build or empty rebuild", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "print-catalogue-build-"));
  const dbPath = path.join(dir, "catalogue.sqlite");
  const opts = {
    dbPath,
    label: "Test",
    printCount: 1,
    createSchema: (db: DatabaseSync) =>
      db.exec("CREATE TABLE prints (id INTEGER PRIMARY KEY)"),
  };
  function readPrints() {
    const db = new DatabaseSync(dbPath, { readOnly: true });
    try {
      return db.prepare("SELECT id FROM prints").all();
    } finally {
      db.close();
    }
  }

  try {
    rebuildPrintCatalogueSqlite({
      ...opts,
      write: (db) => db.exec("INSERT INTO prints VALUES (1)"),
    });
    expect(() =>
      rebuildPrintCatalogueSqlite({
        ...opts,
        write: (db) => db.exec("INSERT INTO prints VALUES (2), (2)"),
      }),
    ).toThrow(/UNIQUE constraint/);
    const write = vi.fn();
    expect(() =>
      rebuildPrintCatalogueSqlite({ ...opts, printCount: 0, write }),
    ).toThrow("with an empty write");
    expect(write).not.toHaveBeenCalled();
    expect(readPrints()).toEqual([{ id: 1 }]);
    expect(readdirSync(dir)).toEqual(["catalogue.sqlite"]);

    rebuildPrintCatalogueSqlite({
      ...opts,
      write: (db) => db.exec("INSERT INTO prints VALUES (3)"),
    });
    expect(readPrints()).toEqual([{ id: 3 }]);
    expect(readdirSync(dir)).toEqual(["catalogue.sqlite"]);

    const unreadablePath = path.join(dir, "unreadable.sqlite");
    writeFileSync(unreadablePath, "old catalogue bytes");
    expect(() =>
      rebuildPrintCatalogueSqlite({
        ...opts,
        dbPath: unreadablePath,
        printCount: 0,
        write,
      }),
    ).toThrow();
    expect(readFileSync(unreadablePath, "utf8")).toBe("old catalogue bytes");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
