import { describe, expect, it } from "vitest";

import {
  createPrintFixture as print,
  groupsOf,
} from "@/providers/shared/cardCatalogue/relationFixtures";

import { buildLeclercRelations } from "./cardRelations";

const page = {
  url: "https://example.org/liste/1",
  observed: "2026-12-25T00:00:00.000Z",
};

describe("relations E.Leclerc", () => {
  it("relie un nom repris, jamais un objet ni une carte de jeu", () => {
    const at = { sourceUrl: page.url };
    const prints = [
      print("leclerc:m21-001", { fr: "SPIDER - MAN" }, at),
      print("leclerc:m21-002", { fr: "Fixeez — Hulk" }, at),
      print("leclerc:m21-003", { fr: "Mjolnir" }, at),
      print("leclerc:m21-004", { fr: "Courage +5" }, at),
      print("leclerc:m21-005", { fr: "Hulk &amp; Spider-Man" }, at),
      print("leclerc:m21-006", { fr: "HULK , CORPS THOR" }, at),
      print("leclerc:m21-007", { fr: "Kro" }, at),
    ];
    const relations = buildLeclercRelations({
      op: { providerId: "leclercm21", family: "marvel" },
      observed: page.observed,
      prints,
      family: [
        ...prints,
        print("leclerc:m22-001", { fr: "Spider-Man" }),
        print("leclerc:m22-002", { fr: "Hulk 2" }),
        print("leclerc:m22-003", { fr: "Mjolnir" }),
        print("leclerc:m22-004", { fr: "Courage +5" }),
      ],
    });
    const people = (key: string) =>
      groupsOf(relations, "character", `leclerc:m21-${key}`);
    expect(people("001")).toEqual(["leclerc-marvel-spider-man (deduced)"]);
    expect(people("002")).toEqual(["leclerc-marvel-hulk (deduced)"]);
    expect(people("005")).toHaveLength(2);
    for (const key of ["003", "004", "006", "007"]) {
      expect(people(key)).toEqual([]);
    }
  });
});
