import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it, vi } from "vitest";

import { createLocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";

import { dbsJccDbzcollectionNamesLedgerPath } from "../harvest/dbzcollectionNames";
import { restoreBorrowedFrenchTitles } from "./borrowedFrenchTitles";

it("rend son nom français à une carte qui portait celui d'une boutique", () => {
  const root = mkdtempSync(path.join(tmpdir(), "jcc-fr-titles-"));
  vi.stubEnv("PLACARR_DATA_DIR", root);
  const index = createLocalPrintsIndex("dragonball/jcc");
  try {
    const print = (
      set: string,
      number: string,
      fr: string,
      other: { lang: string; fullName: string },
    ) => ({
      printKey: `dbsjcc:${set}-${number}`,
      setCode: set,
      number,
      cardType: "d",
      titles: [{ lang: "fr", fullName: fr, rarity: "Rare" }, other],
    });
    index.writePrints([
      print("part1", "d0012a", "レッド総帥", {
        lang: "ja",
        fullName: "レッド総帥",
      }),
      print("part1", "d0101a", "Special Beam Cannon", {
        lang: "en",
        fullName: "Special Beam Cannon",
      }),
      // Tirage japonais sans nom français connu.
      print("part1", "d0512", "バビディ", { lang: "ja", fullName: "バビディ" }),
      // Deux noms pour le même numéro : on ne choisit pas.
      print("part10", "d0888", "Nappa", { lang: "en", fullName: "Nappa" }),
      // Titre français propre, différent de la liste : on n'y touche pas.
      print("part2", "d0200", "Son Gokû", { lang: "ja", fullName: "孫悟空" }),
    ]);
    const ledger = dbsJccDbzcollectionNamesLedgerPath();
    expect(ledger.startsWith(root)).toBe(true);
    mkdirSync(path.dirname(ledger), { recursive: true });
    const name = (setCode: string, number: string, value: string) => ({
      setCode,
      number,
      name: value,
    });
    writeFileSync(
      ledger,
      JSON.stringify({
        names: [
          name("part1", "d0012", "Général rouge"),
          name("part1", "d0101", "Makkankosappo"),
          name("part10", "d0888", "Nappa"),
          name("part10", "d0888", "Nappz"),
          name("part2", "d0200", "Goku"),
        ],
      }),
    );

    expect(restoreBorrowedFrenchTitles(index)).toEqual({
      restored: 2,
      removed: 1,
    });
    const fr = (key: string) => {
      const row = index.lookupRow(`dbsjcc:${key}`, { language: "fr" });
      return row?.lang === "fr" ? [row.fullName, row.rarity] : null;
    };
    expect(fr("part1-d0012a")).toEqual(["Général rouge", "Rare"]);
    expect(fr("part1-d0101a")).toEqual(["Makkankosappo", "Rare"]);
    expect(fr("part1-d0512")).toBeNull();
    expect(fr("part10-d0888")).toEqual(["Nappa", "Rare"]);
    expect(fr("part2-d0200")).toEqual(["Son Gokû", "Rare"]);
    expect(restoreBorrowedFrenchTitles(index)).toEqual({
      restored: 0,
      removed: 0,
    });
  } finally {
    index.resetCache();
    vi.unstubAllEnvs();
    rmSync(root, { recursive: true, force: true });
  }
});
