import { describe, expect, it } from "vitest";

import {
  createPrintFixture as print,
  groupsOf,
} from "@/providers/shared/cardCatalogue/relationFixtures";

import { buildBleachRelations } from "./cardRelations";

const page = {
  url: "https://example.org/liste/1",
  observed: "2026-12-25T00:00:00.000Z",
};

describe("relations Bleach Soul Card Battle", () => {
  const relations = buildBleachRelations({
    ledgers: [
      {
        ...page,
        cards: [
          { set: "a", number: "001", type: "ame" },
          { set: "e", number: "001", type: "evenement" },
        ],
      },
      { ...page, cards: [{ set: "s", number: "001", type: "メインソウル" }] },
    ],
    prints: [
      print("bleachscb:a-001", { fr: "Ichigo Kurosaki" }),
      print("bleachscb:e-001", { fr: "Entraînement" }),
      print("bleachscb:s-001", { ja: "志波 空鶴＆兕丹坊" }),
    ],
    decks: [
      {
        slug: "starter",
        name: "Starter",
        lang: null,
        setCode: null,
        declaredCardCount: 3,
        guaranteedPrints: [
          { printKey: "bleachscb:a-001", qty: 1 },
          { printKey: "bleachscb:e-001", qty: 2 },
        ],
      },
    ],
  });

  it("ne prend un personnage que sur une carte âme", () => {
    const people = (key: string) =>
      groupsOf(relations, "character", `bleachscb:${key}`);
    expect(people("a-001")).toEqual(["ichigo-kurosaki (source)"]);
    expect(people("e-001")).toEqual([]);
    expect(people("s-001")).toEqual([
      expect.stringContaining("(deduced)"),
      expect.stringContaining("(deduced)"),
    ]);
  });

  it("garde les quantités du starter", () => {
    expect(relations.decks![0]!.cards).toEqual([
      { card: "a-001", quantity: 1 },
      { card: "e-001", quantity: 2 },
    ]);
  });
});
