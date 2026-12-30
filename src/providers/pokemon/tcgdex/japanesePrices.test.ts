import { expect, it } from "vitest";

import { japanesePrintPrices } from "./japanesePrices";
import type { JapaneseGroup, JapaneseSet } from "./japaneseGroups";

const at = "2026-12-30T10:00:00.000Z";
const set: JapaneseSet = {
  setId: "s4a-ja",
  code: "s4a",
  releasedAt: "2020-11-20",
  cards: ["001", "002", "003", "004"].map((localId) => ({
    localId,
    title: "モクロー",
  })),
};
const product = (productId: number, number: string) => ({
  productId,
  number,
  title: `Rowlet - ${number}`,
  rarity: null,
});
const group: JapaneseGroup = {
  groupId: 23643,
  products: new Map([
    ["001", product(1, "001/190")],
    ["002", product(2, "002/190")],
    ["003", product(3, "003/190")],
  ]),
  // Deux produits de même titre sous ce numéro : lequel est la carte ?
  sharedNumbers: new Set(["003"]),
};

it("range chaque prix sous son tirage, avec date et lien", () => {
  const prints = japanesePrintPrices([set], new Map([["s4a-ja", group]]), [
    [1, { normal: { cents: 18, observedAt: at } }],
    [3, { holo: { cents: 900, observedAt: at } }],
  ]);
  expect(prints).toEqual({
    "pokemon:s4a.ja-001": {
      title: "Rowlet",
      sourceUrl: "https://www.tcgplayer.com/product/1",
      prices: { normal: { cents: 18, observedAt: at } },
    },
  });
});
