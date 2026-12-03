import { mkdtempSync, rmSync, utimesSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";

import {
  addMissingSqliteColumns,
  createSqliteIndexHandle,
  sqliteTableColumns,
} from "./sqliteIndexHandle";

describe("sqliteTableColumns / addMissingSqliteColumns", () => {
  it("lit les colonnes et ajoute seulement celles qui manquent", () => {
    const db = new DatabaseSync(":memory:");
    db.exec("CREATE TABLE prints (print_key TEXT, lang TEXT)");
    expect([...sqliteTableColumns(db, "prints")]).toEqual([
      "print_key",
      "lang",
    ]);

    addMissingSqliteColumns(db, "prints", [
      { name: "lang", ddl: "TEXT" },
      { name: "printed", ddl: "INTEGER NOT NULL DEFAULT 1" },
    ]);
    expect(sqliteTableColumns(db, "prints").has("printed")).toBe(true);
    db.close();
  });

  it("table absente : aucune colonne, rien d'ajouté ni d'erreur", () => {
    const db = new DatabaseSync(":memory:");
    expect(sqliteTableColumns(db, "missing").size).toBe(0);
    expect(() =>
      addMissingSqliteColumns(db, "missing", [{ name: "x", ddl: "TEXT" }]),
    ).not.toThrow();
    db.close();
  });
});

describe("createSqliteIndexHandle", () => {
  const dirs: string[] = [];
  const tempFile = (name = "index.sqlite") => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "sqlite-handle-"));
    dirs.push(dir);
    return path.join(dir, name);
  };
  const writeIndex = (file: string, version: string | null) => {
    const db = new DatabaseSync(file);
    db.exec("CREATE TABLE IF NOT EXISTS index_meta (key TEXT, value TEXT)");
    db.exec("DELETE FROM index_meta");
    if (version) {
      db.prepare(
        "INSERT INTO index_meta (key, value) VALUES ('schema_version', ?)",
      ).run(version);
    }
    db.close();
  };

  afterEach(() => {
    for (const dir of dirs.splice(0)) {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("ouvre un fichier à jour, refuse un schéma périmé", () => {
    const file = tempFile();
    writeIndex(file, "1");
    const stale = createSqliteIndexHandle({
      file: () => file,
      schemaVersion: "2",
      label: "test",
    });
    expect(stale.open()).toBeNull();

    const current = createSqliteIndexHandle({
      file: () => file,
      schemaVersion: "1",
      label: "test",
    });
    const db = current.open();
    expect(db).not.toBeNull();
    expect(current.open()).toBe(db);
    current.close();
  });

  it("fichier absent : null, ou créé par `create`", () => {
    const file = tempFile("sub/index.sqlite");
    const plain = createSqliteIndexHandle({ file: () => file, label: "test" });
    expect(plain.open()).toBeNull();

    const created = createSqliteIndexHandle({
      file: () => file,
      label: "test",
      create: (db) => db.exec("CREATE TABLE made (x TEXT)"),
    });
    const db = created.open();
    expect(sqliteTableColumns(db!, "made").has("x")).toBe(true);
    created.close();
  });

  it("prepare avant l'ouverture, configure à chaque ouverture, accept filtre", () => {
    const file = tempFile();
    writeIndex(file, null);
    const calls: string[] = [];
    const handle = createSqliteIndexHandle({
      file: () => file,
      label: "test",
      readOnly: true,
      prepare: (f) => {
        calls.push("prepare");
        const db = new DatabaseSync(f);
        db.exec("CREATE TABLE IF NOT EXISTS prints (k TEXT)");
        db.close();
      },
      configure: () => calls.push("configure"),
      accept: (db) => sqliteTableColumns(db, "prints").size > 0,
    });
    const db = handle.open();
    expect(db).not.toBeNull();
    expect(calls).toEqual(["prepare", "configure"]);
    expect(() => db!.exec("CREATE TABLE nope (x TEXT)")).toThrow();
    handle.open();
    expect(calls).toEqual(["prepare", "configure"]);
    handle.close();

    const refusing = createSqliteIndexHandle({
      file: () => file,
      label: "test",
      accept: () => false,
    });
    expect(refusing.open()).toBeNull();
  });

  it("reopen mtime : rouvre quand le fichier change, lâche quand il disparaît", () => {
    const file = tempFile();
    writeIndex(file, null);
    const handle = createSqliteIndexHandle({
      file: () => file,
      label: "test",
      reopen: "mtime",
    });
    const first = handle.open();
    expect(handle.open()).toBe(first);

    const later = new Date(Date.now() + 5_000);
    utimesSync(file, later, later);
    const second = handle.open();
    expect(second).not.toBeNull();
    expect(second === first).toBe(false);

    rmSync(file);
    expect(handle.open()).toBeNull();
  });

  it("reopen path : rouvre quand le chemin change", () => {
    const a = tempFile();
    const b = tempFile();
    writeIndex(a, null);
    writeIndex(b, null);
    let current = a;
    const handle = createSqliteIndexHandle({
      file: () => current,
      label: "test",
      reopen: "path",
    });
    const first = handle.open();
    current = b;
    const second = handle.open();
    expect(second === first).toBe(false);
    handle.close();
  });

  it("useMemory prime sur le fichier", () => {
    const handle = createSqliteIndexHandle({
      file: () => tempFile(),
      label: "test",
    });
    const memory = new DatabaseSync(":memory:");
    handle.useMemory(memory);
    expect(handle.open()).toBe(memory);
    handle.useMemory(null);
    expect(handle.open()).toBeNull();
  });
});
