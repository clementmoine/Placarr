/**
 * Lecture dbzcollection.fr des Lamincards (pages série réelles, réduites).
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  parseDbzcPrintedNumber,
  parseDbzcollectionListing,
  dbzcGroupingCandidates,
} from "./dbzcollection";

function fixture(name: string): string {
  return readFileSync(
    path.join(__dirname, "../../shared/dbzcollection/fixtures", name),
    "utf8",
  );
}

describe("parseDbzcollectionListing", () => {
  it("reads the FR series with Silver parallels and packaging SKUs", () => {
    const parsed = parseDbzcollectionListing(
      fixture("serie-lamincards-fr-part1.html"),
    );
    expect(parsed.cards).toEqual([
      {
        printed: "1",
        number: "0001",
        grouping: null,
        rarityLabel: null,
        cardId: "20679",
        thumbPath: "/cartes/94/353/h100_20679_carte.jpg",
        facePath: "/cartes/94/353/h400_20679_carte.jpg",
        name: "Bubbles",
      },
      {
        printed: "2",
        number: "0002",
        grouping: null,
        rarityLabel: null,
        cardId: "20680",
        thumbPath: "/cartes/94/353/h100_20680_carte.jpg",
        facePath: "/cartes/94/353/h400_20680_carte.jpg",
        name: "Bulma",
      },
      {
        printed: "8",
        number: "0008",
        grouping: "s",
        rarityLabel: "Silver",
        cardId: "20841",
        thumbPath: "/cartes/94/353/h100_20841_carte.jpg",
        facePath: "/cartes/94/353/h400_20841_carte.jpg",
        name: "Krillin",
      },
    ]);
    expect(parsed.packs.map((p) => [p.packId, p.label])).toEqual([
      ["299", "Booster"],
      ["279", "Booster box"],
      ["1514", "Box"],
    ]);
  });

  it("reads IT numbers printed with their parallel letter (S5)", () => {
    const parsed = parseDbzcollectionListing(
      fixture("serie-lamincards-it-part2.html"),
    );
    expect(
      parsed.cards.map((c) => [c.cardId, c.number, c.grouping, c.name]),
    ).toEqual([
      ["16364", "0001", null, "Bubbles"],
      ["16334", "0005", "s", "Krillin"],
    ]);
    expect(parsed.packs).toEqual([]);
  });
});

describe("parseDbzcPrintedNumber", () => {
  it.each([
    ["n° 1", { printed: "1", grouping: null }],
    ["S5", { printed: "5", grouping: "s" }],
    ["G7", { printed: "7", grouping: "g" }],
    ["65", { printed: "65", grouping: null }],
  ])("%s", (raw, expected) => {
    expect(parseDbzcPrintedNumber(raw)).toEqual(expected);
  });
});

describe("dbzcGroupingCandidates", () => {
  it("tries metalsil for Silver parallels", () => {
    expect(dbzcGroupingCandidates("s", "Silver")).toEqual([
      "s",
      "metalsil",
      "argento",
    ]);
  });
});
