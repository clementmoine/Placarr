import { describe, expect, it } from "vitest";

import {
  createPrintFixture as print,
  groupsOf,
} from "@/providers/shared/cardCatalogue/relationFixtures";

import { buildMythosRelations } from "./cardRelations";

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

const relations = buildMythosRelations({
  known,
  pages: { ks1: page, ss2: page },
  prints: [
    print("mythos:ks1-0104", { en: "Sasuke Uchiha — Avenger" }),
    print("mythos:ks1e2-0104", { en: "Sasuke Uchiha — Avenger" }),
    print("mythos:ks1promo-0104-sp", { fr: "Sasuke Uchiha – Vengeur" }),
    print("mythos:ks1-0104-sg", { en: "Itachi Uchiha — Rogue" }),
    print("mythos:ss2-0104", { en: "Seimei — Leader" }),
    print("mythos:ss2-0105", { en: "Seimei — Reborn" }),
    print("mythos:ss2-0106", { en: "Unknown — Alone" }),
    print("mythos:ss2-0107", { en: "Chakra Pill" }),
    print("mythos:ss2-0108", { en: "Naruto — Smile" }),
    print("mythos:ss2-0109", { en: "Naruto — Laugh" }),
  ],
});

describe("relations Naruto Mythos", () => {
  it("réunit les éditions d'un numéro, sauf si le nom change", () => {
    for (const key of ["ks1-0104", "ks1e2-0104", "ks1promo-0104-sp"]) {
      expect(groupsOf(relations, "card", `mythos:${key}`)).toEqual([
        "ks1-0104 (source)",
      ]);
    }
    expect(groupsOf(relations, "card", "mythos:ks1-0104-sg")).toEqual([
      "ks1-0104-itachi-uchiha (source)",
    ]);
  });

  it("déduit le personnage d'un nom connu ou repris", () => {
    const people = (key: string) =>
      groupsOf(relations, "character", `mythos:${key}`);
    expect(people("ks1-0104")).toEqual(["sasuke-uchiha (deduced)"]);
    expect(people("ss2-0104")).toEqual(["seimei (deduced)"]);
    expect(people("ss2-0108")).toEqual(["naruto-uzumaki (deduced)"]);
    expect(people("ss2-0106")).toEqual([]);
    expect(people("ss2-0107")).toEqual([]);
  });
});
