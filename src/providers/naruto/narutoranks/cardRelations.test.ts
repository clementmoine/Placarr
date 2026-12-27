import { describe, expect, it } from "vitest";

import {
  createPrintFixture as print,
  groupsOf,
} from "@/providers/shared/cardCatalogue/relationFixtures";

import { buildRanksRelations } from "./cardRelations";

const page = {
  url: "https://example.org/liste/1",
  observed: "2026-12-25T00:00:00.000Z",
};
const known = [
  { en: "Naruto Uzumaki" },
  { en: "Sasuke Uchiha" },
  { en: "Itachi Uchiha" },
  { en: "Sakura Haruno" },
];

describe("relations Naruto Ninja Ranks", () => {
  it("sépare les groupes joints d'un trait d'union", () => {
    const relations = buildRanksRelations({
      known,
      page,
      prints: [
        print("naruto:nr-0001", { fr: "Naruto-Sakura-Sasuke" }),
        print("naruto:nr-0002", { fr: "Checklist" }),
      ],
    });
    expect(groupsOf(relations, "character", "naruto:nr-0001")).toEqual([
      "naruto-uzumaki (deduced)",
      "sakura-haruno (deduced)",
      "sasuke-uchiha (deduced)",
    ]);
    expect(groupsOf(relations, "character", "naruto:nr-0002")).toEqual([]);
    expect(groupsOf(relations, "card", "naruto:nr-0002")).toEqual([
      "ranks-nr-0002 (source)",
    ]);
  });
});
