import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { afterEach, describe, expect, it } from "vitest";

import { migrateProductsSchema } from "@/providers/shared/sealedProducts/productsSqlite";

import type { CcgtraderSetsLedger } from "./harvestSets";
import {
  ccgtraderSetIndexFromLedger,
  ccgtraderSetInfo,
  ccgtraderSetSortKey,
  codeByNormalizedKey,
  installCcgtraderSetIndex,
} from "./setIndex";

const tmpDirs: string[] = [];

afterEach(() => {
  for (const dir of tmpDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function tempDb(): string {
  const root = mkdtempSync(path.join(os.tmpdir(), "placarr-ccgtrader-sets-"));
  tmpDirs.push(root);
  const dbPath = path.join(root, "catalog.sqlite");
  const db = new DatabaseSync(dbPath);
  migrateProductsSchema(db);
  db.close();
  return dbPath;
}

const LEDGER: CcgtraderSetsLedger = {
  source: "https://www.ccgtrader.net/games/jeu",
  observed: "2026-11-10T09:16:29.505Z",
  urlTitle: "jeu",
  gameId: "01a1e610-0000-0000-0000-000000000001",
  name: "Jeu",
  publisher: null,
  inPrint: true,
  seriesCount: 1,
  setCount: 3,
  series: [{ id: 1, name: "Bloc A", sort: 1 }],
  sets: [
    {
      id: 10,
      name: "Galactic Battle [BT1]",
      urlTitle: "galactic-battle",
      releaseDate: "2017-07-28",
      status: "published",
      seriesName: "Bloc A",
    },
    {
      id: 11,
      name: "Sans code",
      urlTitle: "sans-code",
      releaseDate: "2018-01-01 00:00:00",
      status: "published",
      seriesName: null,
    },
    {
      id: 12,
      name: "Brouillon [BT9]",
      urlTitle: "brouillon",
      releaseDate: null,
      status: "draft",
      seriesName: "Bloc A",
    },
  ],
};

const bracketCode = (name: string) =>
  name.match(/\[([A-Za-z0-9-]+)\]/)?.[1]?.toLowerCase() ?? null;

describe("ccgtraderSetIndexFromLedger", () => {
  it("indexe nom, date et série par code ; garde ce qui ne correspond à rien", () => {
    const doc = ccgtraderSetIndexFromLedger(LEDGER, (set) =>
      bracketCode(set.name),
    );
    expect(doc.byCode.bt1).toEqual({
      name: "Galactic Battle",
      releaseDate: "2017-07-28",
      series: "Bloc A",
    });
    expect(doc.unmatched).toEqual(["Sans code"]);
    expect(doc.byCode.bt9).toBeUndefined();
    expect(doc.source).toBe("https://www.ccgtrader.net/games/jeu");
  });
});

describe("installCcgtraderSetIndex / lecture", () => {
  it("sert le nom et une clé de tri par date depuis pack_documents", () => {
    const dbPath = tempDb();
    const doc = ccgtraderSetIndexFromLedger(LEDGER, (set) =>
      bracketCode(set.name),
    );
    expect(installCcgtraderSetIndex("jeu", doc, { dbPath })).toEqual({
      codes: 1,
      unmatched: 1,
    });
    expect(ccgtraderSetInfo("jeu", "BT1", { dbPath })?.name).toBe(
      "Galactic Battle",
    );
    expect(ccgtraderSetSortKey("jeu", "bt1", { dbPath })).toBe(
      Date.UTC(2017, 6, 28) / 86_400_000,
    );
    expect(ccgtraderSetInfo("jeu", "zz", { dbPath })).toBeNull();
    expect(ccgtraderSetSortKey("jeu", "zz", { dbPath })).toBeNull();
  });
});

describe("codeByNormalizedKey", () => {
  it("retrouve le code local quand les deux écritures diffèrent", () => {
    const normalize = (code: string) =>
      code
        .toLowerCase()
        .replace(/^dbs-/, "")
        .replace(/^([a-z]+)0*(\d+)$/, "$1$2");
    const codeOf = codeByNormalizedKey(["bt1", "sd01", "ex01"], normalize);
    expect(codeOf("BT01")).toBe("bt1");
    expect(codeOf("DBS-SD01")).toBe("sd01");
    expect(codeOf("ex1")).toBe("ex01");
    expect(codeOf("tb9")).toBeNull();
  });
});
