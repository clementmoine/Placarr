import { describe, expect, it } from "vitest";

import {
  createPrintFixture as print,
  groupsOf,
} from "@/providers/shared/cardCatalogue/relationFixtures";

import { buildUltraRelations } from "./cardRelations";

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

describe("relations Naruto Ultra Challenge", () => {
  it("rapproche un prénom d'un personnage connu", () => {
    const relations = buildUltraRelations({
      known,
      page,
      prints: [
        print("naruto:uc-0001", { fr: "Sasuke" }),
        print("naruto:uc-0002", { fr: "Sasuke" }),
        print("naruto:uc-0003", { fr: "Shuriken" }),
      ],
    });
    for (const key of ["naruto:uc-0001", "naruto:uc-0002"]) {
      expect(groupsOf(relations, "character", key)).toEqual([
        "sasuke-uchiha (deduced)",
      ]);
    }
    expect(groupsOf(relations, "character", "naruto:uc-0003")).toEqual([]);
    expect(groupsOf(relations, "card", "naruto:uc-0001")).toEqual([
      "ultra-uc-0001 (source)",
    ]);
  });
});
