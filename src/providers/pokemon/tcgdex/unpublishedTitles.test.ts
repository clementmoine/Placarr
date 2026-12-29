import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  removeUnpublishedTitles,
  resetTcgdexIndexCache,
  tcgdexDbPath,
  writeTcgdexSet,
} from "./indexStore";
import { isUnpublishedTitle, unpublishedTitleCount } from "./unpublishedTitles";

let dataRoot = "";
beforeEach(() => {
  dataRoot = mkdtempSync(path.join(os.tmpdir(), "placarr-unpublished-"));
  vi.stubEnv("PLACARR_DATA_DIR", dataRoot);
});
afterEach(() => {
  resetTcgdexIndexCache();
  rmSync(dataRoot, { recursive: true, force: true });
  vi.unstubAllEnvs();
});

const numbers = ["1", "3"];
function write(lang: string) {
  writeTcgdexSet({
    cardsRoot: path.join(dataRoot, "cards"),
    set: {
      setId: "pop7",
      lang,
      name: "POP Series 7",
      serieName: "POP",
      releasedAt: null,
      totalCount: 17,
      officialCount: 17,
    },
    prints: numbers.map((localId) => ({
      printKey: `pokemon:pop7-${localId}`,
      setId: "pop7",
      localId,
      providerId: `pop7-${localId}`,
      imageBaseUrl: null,
    })),
    titles: numbers.map((localId) => ({
      printKey: `pokemon:pop7-${localId}`,
      lang,
      name: `carte ${localId}`,
      setName: "POP Series 7",
      serieName: "POP",
    })),
  });
}

function stored(table: "print_titles" | "print_assets"): string[] {
  const db = new DatabaseSync(tcgdexDbPath());
  try {
    return db
      .prepare(`SELECT lang || ':' || print_key AS k FROM ${table} ORDER BY k`)
      .all()
      .map((row) => String(row.k));
  } finally {
    db.close();
  }
}

const EXPECTED = [
  "en:pokemon:pop7-1",
  "en:pokemon:pop7-3",
  "fr:pokemon:pop7-3",
];

describe("titres jamais publiés dans une langue", () => {
  it("reconnaît la carte dans sa seule langue concernée", () => {
    const card = { setId: "pop7", localId: "1" };
    expect(isUnpublishedTitle({ ...card, lang: "fr" })).toBe(true);
    expect(isUnpublishedTitle({ ...card, lang: "en" })).toBe(false);
    expect(
      isUnpublishedTitle({ setId: "dpp", localId: "dp54", lang: "en" }),
    ).toBe(true);
    // Pour que la Sync ne croie pas la série incomplète à chaque passage.
    expect(unpublishedTitleCount("pop7", "fr")).toBe(15);
    expect(unpublishedTitleCount("pop7", "en")).toBe(0);
  });

  it("n'écrit pas le titre, et garde la carte dans l'autre langue", () => {
    write("fr");
    write("en");
    expect(stored("print_titles")).toEqual(EXPECTED);
    expect(stored("print_assets")).toEqual(EXPECTED);
  });

  it("retire un titre écrit avant le relevé", () => {
    write("fr");
    write("en");
    const db = new DatabaseSync(tcgdexDbPath());
    db.exec(`
      INSERT INTO print_titles (print_key, lang, name) VALUES ('pokemon:pop7-1', 'fr', 'Pharamp');
      INSERT INTO print_assets (print_key, lang) VALUES ('pokemon:pop7-1', 'fr');
    `);
    db.close();
    expect(removeUnpublishedTitles()).toBe(1);
    expect(removeUnpublishedTitles()).toBe(0);
    expect(stored("print_titles")).toEqual(EXPECTED);
    expect(stored("print_assets")).toEqual(EXPECTED);
  });
});
