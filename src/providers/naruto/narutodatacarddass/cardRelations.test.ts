import { describe, expect, it } from "vitest";

import { assertCardRelations } from "@/providers/shared/cardCatalogue/relationsStore";

import { buildDataCarddassRelations } from "./cardRelations";

const print = (setCode: string, number: string, ja?: string) => ({
  printKey: `datacarddass:${setCode}-${number}`,
  setCode,
  number,
  cardType: setCode,
  grouping: null,
  category: null,
  sourceUrl:
    "http://www.carddass.com/naruto/mission/cardlist/battle_card.shtml",
  titles: (ja ? { ja } : {}) as Record<string, string>,
});
const row = (printed: string, editionNote: string | null) => ({
  printed,
  name: null,
  subtitle: null,
  rarity: null,
  editionNote,
  extra: [],
});

const relations = buildDataCarddassRelations({
  observed: "2026-12-26T00:00:00.000Z",
  url: "http://www.carddass.com/naruto/mission/cardlist/battle_card.shtml",
  prints: [
    print("dn", "001t", "うずまきナルト"),
    print("nx", "046", "デイダラ"),
    print("nx", "047", "デイダラ"),
    print("dn", "051t", "九尾のナルト"),
    print("nx", "011", "繧ｵ繧､"),
    print("nx", "012", "繧ｵ繧､"),
    print("dn", "005t", "Carte de combat Sasuke Naruto Narutimate"),
    print("nx", "013"),
  ],
  known: [{ ja: "うずまきナルト", fr: "Naruto Uzumaki" }],
  hinokunian: {
    version: 1,
    source: "https://hinokunian.konohashigure.com/",
    lang: "ja",
    capturedAt: "2026-12-26T00:00:00.000Z",
    releaseCount: 2,
    cardCount: 3,
    releases: [
      {
        path: "cardbattle1.html",
        label: "第一弾",
        cards: [row("DN-001T", null)],
      },
      {
        path: "cardbattle2.html",
        label: "第二弾",
        cards: [row("DN-001T", "再録"), row("DN-999T", "再録")],
      },
    ],
  },
});
const of = (kind: string) =>
  relations.groups
    .filter((group) => group.kind === kind)
    .map((group) => [group.key, group.prints.length, group.proof.basis]);

describe("buildDataCarddassRelations", () => {
  it("rend un contrat valide, chaque tirage dans sa carte", () => {
    expect(() => assertCardRelations(relations)).not.toThrow();
    expect(of("card")).toHaveLength(8);
  });

  it("range une carte reprise dans ses deux vagues", () => {
    expect(of("wave")).toEqual([
      ["cardbattle1", 1, "source"],
      ["cardbattle2", 1, "source"],
    ]);
    expect(of("edition")).toEqual([["reissue", 1, "source"]]);
  });

  it("ne relie que des noms connus ou répétés, toujours en déduit", () => {
    expect(of("character")).toEqual([
      ["naruto-uzumaki", 1, "deduced"],
      ["deidara", 2, "deduced"],
    ]);
  });
});
