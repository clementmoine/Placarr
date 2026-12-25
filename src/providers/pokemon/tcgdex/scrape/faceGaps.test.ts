import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { listPokemonFaceGapTargets } from "./faceGaps";

let root: string;
beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), "poke-gaps-"));
  vi.stubEnv("PLACARR_DATA_DIR", path.join(root, "data"));
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

describe("listPokemonFaceGapTargets", () => {
  it("écarte sur demande un tirage que le catalogue montre déjà (face Live)", () => {
    const dbPath = path.join(root, "catalog.sqlite");
    const db = new DatabaseSync(dbPath);
    db.exec(`
      CREATE TABLE prints (print_key TEXT, set_id TEXT, local_id TEXT);
      CREATE TABLE print_titles (print_key TEXT, lang TEXT, name TEXT);
      CREATE TABLE print_assets (print_key TEXT, lang TEXT, art TEXT);
      INSERT INTO prints VALUES ('a','mep','089'),('b','svp','213'),('c','mfb','1');
      INSERT INTO print_titles VALUES ('a','en','A'),('b','en','B'),('c','en','C');
      INSERT INTO print_assets VALUES ('a','en','art.webp'),('b','en',NULL);
    `);
    db.close();
    const keys = (withoutCatalogueArt: boolean) =>
      listPokemonFaceGapTargets({
        dbPath,
        languages: ["en"],
        withoutCatalogueArt,
      }).map((print) => print.printKey);

    expect(keys(false).sort()).toEqual(["a", "b", "c"]);
    expect(keys(true).sort()).toEqual(["b", "c"]);
  });
});
