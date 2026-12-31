import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

import { createLocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";

import { clusterDbsjccCanonicalPrints } from "../canonicalPrint";
import {
  dedupeDbsjccPrintSets,
  stripDbsjccArtLetterFromAssetUrl,
  stripDbsjccArtLetterFromCardFolder,
  stripDbsjccArtLetterFromPrintKey,
} from "./dedupePrintSets";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    item: { findMany: async () => [] },
  },
}));

describe("fusion d'un doublon", () => {
  it("garde le titre de la vraie carte et complète les langues absentes", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "jcc-dedupe-"));
    vi.stubEnv("PLACARR_DATA_DIR", root);
    const index = createLocalPrintsIndex("dragonball/jcc");
    try {
      for (const [set, folder] of [
        ["part1", "d0012a"],
        ["part9", "d0012b"],
      ] as const) {
        const dir = path.join(root, "dragonball/jcc/cards/fr", set, folder);
        mkdirSync(dir, { recursive: true });
        writeFileSync(path.join(dir, "art.dbzcollection.jpg"), folder);
      }
      index.writePrints([
        {
          printKey: "dbsjcc:part1-d0012a",
          setCode: "part1",
          number: "d0012a",
          cardType: "d",
          titles: [{ lang: "fr", fullName: "Général rouge" }],
        },
        {
          printKey: "dbsjcc:part1-d0012",
          setCode: "part1",
          number: "d0012",
          cardType: "part1",
          titles: [
            { lang: "fr", fullName: "レッド総帥", rarity: "Rare" },
            { lang: "ja", fullName: "レッド総帥" },
          ],
        },
      ]);

      const report = await dedupeDbsjccPrintSets();

      expect(report.aliasLedgerPath.startsWith(root)).toBe(true);
      expect(report.aliasesRemoved).toBe(1);
      expect(index.lookupRow("dbsjcc:part1-d0012")).toBeNull();
      expect(
        index.lookupRow("dbsjcc:part1-d0012a", { language: "fr" }),
      ).toMatchObject({ fullName: "Général rouge", rarity: "Rare" });
      expect(
        index.lookupRow("dbsjcc:part1-d0012a", { language: "ja" })?.fullName,
      ).toBe("レッド総帥");
    } finally {
      index.resetCache();
      vi.unstubAllEnvs();
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("dedupe clustering contract", () => {
  it("assigns letters only when several face families share a number", () => {
    const shared = "abc";
    const prints = clusterDbsjccCanonicalPrints([
      { setCode: "part1", number: "d0123", artHash: "h1" },
      { setCode: "part2", number: "d0123", artHash: shared },
      { setCode: "part3", number: "d0123", artHash: shared },
    ]);
    expect(prints.map((p) => p.printKey).sort()).toEqual([
      "dbsjcc:part1-d0123a",
      "dbsjcc:part2-d0123b",
    ]);
    expect(
      prints.find((p) => p.printKey === "dbsjcc:part2-d0123b")?.setCodes,
    ).toEqual(["part2", "part3"]);
  });
});

describe("strip collapsed art letters", () => {
  it("drops a single trailing art letter before optional grouping", () => {
    expect(stripDbsjccArtLetterFromCardFolder("d0007a")).toBe("d0007");
    expect(stripDbsjccArtLetterFromCardFolder("d0250b-kaio")).toBe(
      "d0250-kaio",
    );
    expect(stripDbsjccArtLetterFromCardFolder("d0153b-main")).toBe(
      "d0153-main",
    );
    expect(stripDbsjccArtLetterFromCardFolder("d0007")).toBeNull();
    expect(stripDbsjccArtLetterFromCardFolder("detecteur")).toBeNull();
  });

  it("rewrites printKeys and asset URLs the same way", () => {
    expect(stripDbsjccArtLetterFromPrintKey("dbsjcc:part1-d0007a")).toBe(
      "dbsjcc:part1-d0007",
    );
    expect(stripDbsjccArtLetterFromPrintKey("dbsjcc:part4-d0250b-kaio")).toBe(
      "dbsjcc:part4-d0250-kaio",
    );
    expect(
      stripDbsjccArtLetterFromAssetUrl(
        "/assets/dragonball/jcc/cards/fr/part1/d0007a/art.dbzcollection.jpg",
      ),
    ).toBe("/assets/dragonball/jcc/cards/fr/part1/d0007/art.dbzcollection.jpg");
  });
});
