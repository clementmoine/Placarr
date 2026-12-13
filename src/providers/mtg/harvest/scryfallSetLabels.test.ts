import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { afterEach, describe, expect, it } from "vitest";

import { migrateProductsSchema } from "@/providers/shared/sealedProducts/productsSqlite";

import {
  installScryfallSetLabels,
  scryfallSetLabel,
  scryfallSetLabelsFromRows,
} from "./scryfallSetLabels";

const tmpDirs: string[] = [];

afterEach(() => {
  for (const dir of tmpDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function tempDb(): string {
  const root = mkdtempSync(path.join(os.tmpdir(), "placarr-scryfall-labels-"));
  tmpDirs.push(root);
  const dbPath = path.join(root, "catalog.sqlite");
  const db = new DatabaseSync(dbPath);
  migrateProductsSchema(db);
  db.close();
  return dbPath;
}

const ROWS = [
  {
    code: "10E",
    name: "Tenth Edition",
    released_at: "2007-07-13",
    set_type: "core",
    scryfall_uri: "https://scryfall.com/sets/10e",
  },
  { code: "arn", name: " Arabian Nights ", released_at: "1993-12-17" },
  { code: "", name: "Sans code" },
  { code: "xyz" },
];

describe("scryfallSetLabelsFromRows", () => {
  it("indexe les noms par code en minuscules, sans les lignes incomplètes", () => {
    const doc = scryfallSetLabelsFromRows(ROWS, "2026-12-13T00:00:00.000Z");
    expect(Object.keys(doc.byCode).sort()).toEqual(["10e", "arn"]);
    expect(doc.byCode["10e"]).toEqual({
      name: "Tenth Edition",
      releasedAt: "2007-07-13",
      sourceUrl: "https://scryfall.com/sets/10e",
    });
    expect(doc.byCode.arn).toEqual({
      name: "Arabian Nights",
      releasedAt: "1993-12-17",
      sourceUrl: null,
    });
  });
});

describe("installScryfallSetLabels / scryfallSetLabel", () => {
  it("sert le nom Scryfall d'un code depuis pack_documents", () => {
    const dbPath = tempDb();
    const installed = installScryfallSetLabels(
      scryfallSetLabelsFromRows(ROWS, "2026-12-13T00:00:00.000Z"),
      { dbPath },
    );
    expect(installed.codes).toBe(2);
    expect(scryfallSetLabel("10E", { dbPath })).toBe("Tenth Edition");
    expect(scryfallSetLabel("inconnu", { dbPath })).toBeNull();
  });
});
