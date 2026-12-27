import { describe, expect, it } from "vitest";

import {
  createPrintFixture as print,
  groupsOf,
} from "@/providers/shared/cardCatalogue/relationFixtures";

import { buildKayouRelations } from "./cardRelations";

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

describe("relations Naruto Kayou", () => {
  it("déduit le personnage sans relier un mot ambigu ni une phrase", () => {
    const relations = buildKayouRelations({
      known,
      page,
      prints: [
        print("kayou:t1-r.001", { en: "SASUKE" }),
        print("kayou:t1-r.002", { en: "Uchiha" }),
        print("kayou:t1-r.003", { en: "Sarada Uchiha" }),
        print("kayou:t1-r.004", { en: "The Naruto of tomorrow" }),
        print("kayou:t1-r.005", {}),
      ],
    });
    const people = (key: string) =>
      groupsOf(relations, "character", `kayou:t1-r.${key}`);
    expect(people("001")).toEqual(["sasuke-uchiha (deduced)"]);
    expect(people("002")).toEqual([]);
    expect(people("003")).toEqual(["sarada-uchiha (deduced)"]);
    expect(people("004")).toEqual([]);
    expect(groupsOf(relations, "card", "kayou:t1-r.005")).toEqual([
      "t1-r.005 (source)",
    ]);
  });
});
