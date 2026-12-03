import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";

import {
  addMissingSqliteColumns,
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
