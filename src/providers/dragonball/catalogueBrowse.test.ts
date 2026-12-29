import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { packCardDir } from "@/lib/packPaths";

import { createDragonBallCatalogueBrowse } from "./catalogueBrowse";

const PACK = "dragonball/fw";
const ROW = {
  printKey: "dbsfw:fb03-001",
  setCode: "fb03",
  number: "001",
  grouping: null,
  lang: "ja",
  fullName: "Jiren",
  imageUrl: "https://example.test/sample.webp",
};

let tmp: string;
beforeEach(() => {
  tmp = mkdtempSync(path.join(os.tmpdir(), "db-browse-"));
  vi.stubEnv("PLACARR_DATA_DIR", tmp);
  const dir = packCardDir(PACK, { set: "fb03", lang: "ja", card: "001" });
  mkdirSync(dir, { recursive: true });
  for (const name of ["art.bandai.webp", "art.client.webp"]) {
    writeFileSync(path.join(dir, name), "x");
  }
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(tmp, { recursive: true, force: true });
});

describe("liste du catalogue Dragon Ball", () => {
  it("montre la face que montre la fiche, pas le premier fichier du dossier", () => {
    const asked: string[] = [];
    const catalogue = createDragonBallCatalogueBrowse({
      packId: PACK,
      languages: ["ja"],
      defaultLanguage: "ja",
      dbPath: () => path.join(tmp, "absent.sqlite"),
      localArt: (row, lang) => {
        asked.push(`${row.setCode}-${row.number}-${lang}`);
        return "art.client.webp";
      },
      listLanguage: () => [ROW],
      listPage: () => ({ rows: [ROW], total: 1 }),
    });
    const page = catalogue.browsePage({ langs: ["ja"], offset: 0, limit: 5 });
    expect(page.rows[0]?.artUrl).toContain("/ja/fb03/001/art.client.webp");
    expect(catalogue.buildRows()[0]?.artUrl).toContain("art.client.webp");
    expect(asked).toEqual(["fb03-001-ja", "fb03-001-ja"]);
  });
});
