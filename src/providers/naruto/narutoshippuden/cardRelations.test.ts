import { describe, expect, it } from "vitest";

import {
  createPrintFixture as print,
  groupsOf,
} from "@/providers/shared/cardCatalogue/relationFixtures";

import { buildShippudenRelations } from "./cardRelations";

const page = {
  url: "https://example.org/liste/1",
  observed: "2026-12-25T00:00:00.000Z",
};

describe("relations Naruto Shippuden", () => {
  it("ne prend un personnage que sur une carte ninja", () => {
    const relations = buildShippudenRelations({
      known: [{ en: "Tsunade", ja: "綱手" }],
      page,
      prints: [
        print("naruto:shi-0001", { ja: "綱手" }, { cardType: "shi" }),
        print("naruto:prshi-0001", { ja: "ミロク" }, { cardType: "prshi" }),
        print("naruto:mju-0001", { ja: "綱手" }, { cardType: "mju" }),
      ],
    });
    expect(groupsOf(relations, "character", "naruto:shi-0001")).toEqual([
      expect.stringMatching(/^tsunade /),
    ]);
    expect(groupsOf(relations, "character", "naruto:prshi-0001")).toHaveLength(
      1,
    );
    expect(groupsOf(relations, "character", "naruto:mju-0001")).toEqual([]);
    expect(groupsOf(relations, "type", "naruto:mju-0001")).toEqual([
      "jutsu (source)",
    ]);
    expect(groupsOf(relations, "card", "naruto:shi-0001")).toEqual([
      "shippuden-shi-0001 (source)",
    ]);
  });
});
