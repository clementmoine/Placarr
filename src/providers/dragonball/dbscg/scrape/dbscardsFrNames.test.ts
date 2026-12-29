import { describe, expect, it } from "vitest";

import type { DbscardsIndexEntry } from "@/providers/shared/tcgcards/list";

import { dbsPrintKey } from "../identity";
import type { DbsPrintRow, DbsTitleRow } from "../indexStore";
import { frNameTitlesFromDbscards } from "./cardlist";

const entry = (ref: string, name: string): DbscardsIndexEntry =>
  ({
    itemId: null,
    slug: `${ref}-x`,
    ref,
    sku: null,
    name,
    lang: "fr",
    priceText: null,
    price: null,
    currency: null,
    priceDeltaText: null,
    priceDelta: null,
    imageFront: null,
    imageBack: null,
  }) as DbscardsIndexEntry;

const print = (ref: string): DbsPrintRow =>
  ({
    printKey: dbsPrintKey(ref)!,
    setCode: ref.split("-")[0]!,
    number: ref.split("-")[1]!,
    grouping: null,
    cardType: "BATTLE",
    sourceUrl: null,
  }) as DbsPrintRow;

const enTitle = (ref: string, name: string): DbsTitleRow => ({
  printKey: dbsPrintKey(ref)!,
  lang: "en",
  fullName: name,
  rarity: "Expansion Rare[EX]",
  setName: "EXPANSION SET 13",
  color: "Red",
  character: "Frost",
  power: "15000",
  awakenedName: null,
});

describe("frNameTitlesFromDbscards", () => {
  it("pose le nom FR d'un tirage que Bandai FR a oublié", () => {
    const current = {
      prints: [print("ex13-01")],
      titles: [enTitle("ex13-01", "Frost, for the Clan")],
    };
    const added = frNameTitlesFromDbscards(current, [
      entry("ex13-01", "Frost, pour le Clan"),
    ]);
    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({
      printKey: dbsPrintKey("ex13-01")!,
      lang: "fr",
      fullName: "Frost, pour le Clan",
      // champs de structure repris de l'anglais
      rarity: "Expansion Rare[EX]",
      color: "Red",
      character: "Frost",
    });
  });

  it("ne touche pas un tirage qui a déjà un titre FR", () => {
    const current = {
      prints: [print("bt1-001")],
      titles: [
        enTitle("bt1-001", "Son Goku"),
        { ...enTitle("bt1-001", "Son Goku FR officiel"), lang: "fr" },
      ],
    };
    expect(
      frNameTitlesFromDbscards(current, [entry("bt1-001", "Autre nom")]),
    ).toEqual([]);
  });

  it("n'invente pas de carte absente du catalogue", () => {
    const current = { prints: [print("ex13-01")], titles: [] };
    expect(
      frNameTitlesFromDbscards(current, [entry("zz99-999", "Fantôme")]),
    ).toEqual([]);
  });

  it("ignore un nom vide et ne double pas un tirage répété", () => {
    const current = { prints: [print("ex13-02")], titles: [] };
    const added = frNameTitlesFromDbscards(current, [
      entry("ex13-02", "   "),
      entry("ex13-02", "Trunks, Pouvoir de Sauver le Futur"),
      entry("ex13-02", "Doublon"),
    ]);
    expect(added).toHaveLength(1);
    expect(added[0]!.fullName).toBe("Trunks, Pouvoir de Sauver le Futur");
  });
});
