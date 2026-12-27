import { describe, expect, it } from "vitest";

import {
  createPrintFixture as print,
  groupsOf,
} from "@/providers/shared/cardCatalogue/relationFixtures";

import type { DragonBallNames } from "../shared/characterReferences";
import { buildDbsJccRelations } from "./cardRelations";

const page = {
  url: "https://example.org/liste/1",
  observed: "2026-12-25T00:00:00.000Z",
};
const names: DragonBallNames = {
  references: [{ en: "Son Goku" }, { en: "Android 18", fr: "C-18" }],
  pairs: [
    { fr: "Son Goku", ja: "孫悟空" },
    { fr: "C-18", ja: "人造人間１８号" },
  ],
};

describe("relations du JCC Dragon Ball", () => {
  const relations = buildDbsJccRelations({
    observed: page.observed,
    names,
    listings: new Map([["part1", page.url]]),
    japanese: null,
    prints: [
      print("dbsjcc:part1-d0001", { fr: "Son Goku" }),
      print("dbsjcc:part1-d0001-kaio", { fr: "Son Goku" }),
      print("dbsjcc:part1-d0002", { fr: "Kamehameha" }),
      print("dbsjcc:part2-d0001", { fr: "Son Goku" }),
    ],
    decks: [
      {
        slug: "starter",
        name: "Starter",
        lang: "fr",
        setCode: "part1",
        declaredCardCount: 32,
        guaranteedPrints: [
          { printKey: "dbsjcc:part1-d0001", qty: 1 },
          { printKey: "dbsjcc:part1-d0002", qty: 1 },
        ],
      },
    ],
  });

  it("réunit les tirages d'un numéro et déduit le personnage", () => {
    const kaio = "dbsjcc:part1-d0001-kaio";
    expect(groupsOf(relations, "card", kaio)).toEqual(["part1-d0001 (source)"]);
    expect(groupsOf(relations, "character", kaio)).toEqual(["goku (deduced)"]);
    expect(groupsOf(relations, "character", "dbsjcc:part1-d0002")).toEqual([]);
  });

  it("ne dit rien d'un tirage sans page", () => {
    expect(groupsOf(relations, "card", "dbsjcc:part2-d0001")).toEqual([]);
  });

  it("garde le deck sans inventer ses quantités", () => {
    expect(relations.decks).toMatchObject([
      {
        key: "starter",
        cards: [
          { card: "part1-d0001", quantity: null },
          { card: "part1-d0002", quantity: null },
        ],
      },
    ]);
  });
});
