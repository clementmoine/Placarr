import { describe, expect, it } from "vitest";

import { assertCardRelations } from "@/providers/shared/cardCatalogue/relationsStore";

import { buildDbsFwRelations } from "./cardRelations";
import type { DbsFwCardDetail } from "./parse/cardDetail";

const print = (setCode: string, number: string, grouping?: string) => ({
  printKey: `dbsfw:${setCode}-${number}${grouping ? `-${grouping}` : ""}`,
  setCode,
  number,
  grouping: grouping ?? null,
});
const detail = (
  cardNumber: string,
  name: string,
  over: Partial<DbsFwCardDetail> = {},
): DbsFwCardDetail => ({
  cardNumber,
  name,
  rarity: "C",
  cardType: "BATTLE",
  color: "Red",
  cost: null,
  specifiedCost: null,
  power: [],
  comboPower: null,
  specialTraits: [],
  skills: [],
  ...over,
});

const relations = buildDbsFwRelations({
  prints: [
    print("fb01", "001"),
    print("fb01", "001", "p1"),
    print("fb10", "038"),
    print("fb10", "047"),
    print("fb02", "010"),
    print("fp", "022", "p1"),
  ],
  titles: [
    { printKey: "dbsfw:fp-022-p1", lang: "en", fullName: "Son Goku : GT" },
  ],
  facts: {
    capturedAt: "2026-12-25T00:00:00.000Z",
    cards: {
      "FB01-001": detail("FB01-001", "Son Goku", {
        cardType: "LEADER",
        specialTraits: ["Saiyan/Frieza&#039;s Army", "Errata Notice"],
      }),
      "FB10-038": detail("FB10-038", "Vegeta", {
        skills: [
          "place up to 1 &lt;Son Goku/Vegeta&gt; and 1 <Potara>. <DA> cards",
        ],
      }),
      "FB10-047": detail("FB10-047", "Potara", { cardType: "EXTRA" }),
      "FB02-010": detail("FB02-010", "Son Gohan : Adolescence/Piccolo"),
    },
  },
});
const find = (kind: string, key: string) =>
  relations.groups.filter((group) => group.kind === kind && group.key === key);

describe("buildDbsFwRelations", () => {
  it("rend un contrat valide", () => {
    expect(() => assertCardRelations(relations)).not.toThrow();
  });

  it("réunit les illustrations d'un numéro, avec le lien de sa fiche", () => {
    const [card] = find("card", "fb01-001");
    expect(card!.prints).toEqual(["dbsfw:fb01-001", "dbsfw:fb01-001-p1"]);
    expect(card!.proof.url).toMatch(/detail\.php\?card_no=FB01-001$/);
  });

  it("garde une carte sans fiche, sans lui prêter de personnage", () => {
    expect(find("card", "fp-022")).toHaveLength(1);
    expect(find("character", "son-goku-gt")).toEqual([]);
  });

  it("range une fiche japonaise sous le nom du catalogue, sans ses traits", () => {
    const { groups } = buildDbsFwRelations({
      prints: [print("fp", "093")],
      titles: [{ printKey: "dbsfw:fp-093", lang: "ja", fullName: "Kefla" }],
      facts: {
        capturedAt: "2026-12-30T00:00:00.000Z",
        cards: {
          "FP-093": detail("FP-093", "ケフラ", {
            color: "Blue",
            specialTraits: ["サイヤ人/第6宇宙"],
            lang: "ja",
          }),
        },
      },
    });
    expect(groups.map((group) => [group.kind, group.key])).toEqual([
      ["card", "fp-093"],
      ["character", "kefla"],
      ["color", "blue"],
      ["type", "battle"],
    ]);
    expect(groups[0]!.proof.url).toContain("/fw/jp/");
  });

  it("sépare les duos et les traits, entités décodées", () => {
    expect(find("character", "piccolo")[0]!.prints).toEqual(["dbsfw:fb02-010"]);
    expect(find("trait", "frieza-s-army")[0]!.label.en).toBe("Frieza's Army");
    expect(find("trait", "errata-notice")).toEqual([]);
    expect(find("character", "potara")).toEqual([]);
  });

  it("relie personnages et cartes cités, sauf la carte elle-même", () => {
    expect(
      relations.links!.map((link) => [
        link.from.key,
        link.to.kind,
        link.to.key,
      ]),
    ).toEqual([
      ["fb10-038", "character", "son-goku"],
      ["fb10-038", "card", "fb10-047"],
    ]);
  });
});
