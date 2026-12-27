import { describe, expect, it } from "vitest";

import {
  createPrintFixture as print,
  groupsOf,
} from "@/providers/shared/cardCatalogue/relationFixtures";

import { buildCardGameRelations } from "./cardRelations";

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

const relations = buildCardGameRelations({
  known,
  page,
  nindo: [
    { printKey: "narutocardgame:a-cp001", type: "Leader", color: "Red" },
    { printKey: "narutocardgame:b-cp001", type: "Leader" },
    { printKey: "narutocardgame:a-c001", type: "Chakra" },
  ],
  prints: [
    print("narutocardgame:a-cp001", { en: "Naruto Uzumaki" }),
    print("narutocardgame:b-cp001", { en: "Naruto Uzumaki" }),
    print("narutocardgame:a-c001", { en: "Chakra Card (Naruto Uzumaki)" }),
    print("narutocardgame:a-g01", { en: "Sasuke Uchiha" }),
    print("narutocardgame:b-g01", { en: "Itachi Uchiha" }),
  ],
});

describe("relations Naruto Card Game", () => {
  it("relie un code imprimé, jamais un rang de galerie", () => {
    const card = (key: string) =>
      groupsOf(relations, "card", `narutocardgame:${key}`);
    expect(card("a-cp001")).toEqual(card("b-cp001"));
    expect(card("a-g01")).not.toEqual(card("b-g01"));
  });

  it("lit type, couleur et personnage de la source", () => {
    const first = "narutocardgame:a-cp001";
    expect(groupsOf(relations, "type", first)).toEqual(["leader (source)"]);
    expect(groupsOf(relations, "color", first)).toEqual(["red (source)"]);
    expect(groupsOf(relations, "character", first)).toEqual([
      "naruto-uzumaki (source)",
    ]);
    expect(groupsOf(relations, "character", "narutocardgame:a-c001")).toEqual(
      [],
    );
  });
});
