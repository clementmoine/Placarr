import { expect, it } from "vitest";

import { foilMask, MASK_FRAME } from "@/providers/shared/cardFoilMask/foilMask";

import { layoutOfCard } from "../communityMasks/generatedSources";
import {
  mergeSoldFoils,
  namedHolo,
  soldFoilsOnTcgplayer,
  soldLayoutOf,
} from "./soldFoilSources";

const group = (name: string, cards: [number, string, string][]) => ({
  groupId: 1,
  name,
  abbreviation: null,
  releasedAt: null,
  observedAt: "2026-12-27",
  cards: cards.map(([productId, number, title]) => ({
    productId,
    number,
    title,
    rarity: null,
  })),
});
const CARDS = [
  { id: "sm1-101", name: "Eevee", official: 149, promo: false },
  { id: "sm3.5-28", name: "Pikachu", official: 73, promo: false },
  { id: "g1-28", name: "Pikachu", official: 83, promo: false },
  { id: "smp-SM04", name: "Pikachu", official: null, promo: true },
  { id: "svp-046", name: "Bulbasaur", official: null, promo: true },
  { id: "ex14-46", name: "Bulbasaur", official: 100, promo: false },
  { id: "mee-001", name: "Basic Grass Energy", official: 8, promo: false },
];
const sold = (...groups: ReturnType<typeof group>[]) =>
  Object.fromEntries(
    [...soldFoilsOnTcgplayer(groups, CARDS)].map(([id, foils]) => [
      id,
      foils.map(({ finish }) => finish),
    ]),
  );

it("relie un produit à la carte par le numéro, le total et le titre", () => {
  const misc = group("Miscellaneous", [
    [186322, "028/073", "Pikachu - 28/73 (General Mills)"],
    [186321, "101/149", "Eevee (General Mills Promo)"],
    [140165, "SM04", "Pikachu (General Mills)"],
    [1, "028/073", "Raichu (Cosmos Holo)"],
    [2, "028/073", "Pikachu (Pokemon Center)"],
  ]);
  expect(sold(misc)).toEqual({
    "sm3.5-28": ["Sequin"],
    "sm1-101": ["Sequin"],
    "smp-SM04": ["Sequin"],
  });
  expect(soldFoilsOnTcgplayer([misc], CARDS).get("sm3.5-28")).toEqual([
    {
      finish: "Sequin",
      sourceUrl: "https://www.tcgplayer.com/product/186322",
    },
  ]);
});

it("ne devine pas la série d'un numéro sans total", () => {
  const bare = (name: string) =>
    group(name, [
      [3, "046", "Bulbasaur (Cosmos Holo)"],
      [4, "001", "Basic Grass Energy (Cosmos Holo)"],
    ]);
  // Une série de promos désigne la carte promo ; ailleurs, rien ne départage.
  expect(sold(bare("SV: Scarlet & Violet Promo Cards"))).toEqual({
    "svp-046": ["Cosmos"],
  });
  expect(sold(bare("SVE: Scarlet & Violet Energies"))).toEqual({});
});

it("lit le foil que TCGdex nomme, et s'il est le seul", () => {
  expect(namedHolo(["cosmos"])).toEqual([{ finish: "Cosmos", sole: true }]);
  expect(namedHolo([null, "Cosmos"])).toEqual([{ finish: "Cosmos" }]);
  expect(namedHolo([null])).toEqual([]);
  expect(namedHolo(["galaxy"])).toEqual([]);
  expect(namedHolo(undefined)).toEqual([]);
});

it("réunit les deux sources, chacune pour ses langues", () => {
  const merged = mergeSoldFoils([
    { finish: "Cosmos", sole: true, langs: ["fr"], sourceUrl: "/dex" },
    { finish: "Cosmos", langs: ["en"], sourceUrl: "/tcg" },
    { finish: "Sequin", langs: ["en"], sourceUrl: "/gm" },
  ]);
  expect(merged).toEqual([
    {
      finish: "Cosmos",
      material: "Cosmos",
      sole: true,
      langs: ["fr", "en"],
      sourceUrl: "/dex",
    },
    {
      finish: "Sequin",
      material: "Sequin",
      langs: ["en"],
      sourceUrl: "/gm",
    },
  ]);
});

it("détoure la fenêtre de l'époque, sans la pastille d'évolution", () => {
  const card = (id: string, stage: string, over = {}) => ({
    id,
    name: "Gloom",
    category: "Pokemon",
    rarity: "Common",
    stage,
    ...over,
  });
  const layout = soldLayoutOf(card("sv10-1", "Basic"))!;
  expect(layout.window).toEqual([46, 80, 554, 392]);
  const [left, top, right, bottom] = layout.window;
  const empty = new Uint8Array((right - left) * (bottom - top));
  const at = (mask: Uint8Array, x: number, y: number) =>
    mask[y * MASK_FRAME.width + x];
  const basic = foilMask(layoutOfCard(card("sv10-1", "Basic"), layout), empty);
  const evolved = foilMask(
    layoutOfCard(card("sv10-1", "Stage1"), layout),
    empty,
  );
  expect([at(basic, 60, 100), at(basic, 300, 600)]).toEqual([255, 0]);
  expect([at(evolved, 60, 100), at(evolved, 300, 200)]).toEqual([0, 255]);

  expect(
    soldLayoutOf(card("sv10-9", "", { category: "Trainer" }))?.window,
  ).toEqual([46, 116, 554, 428]);
  // Un objet se cherche sous un autre mot ; un stade n'a pas de sujet.
  const depicted = (trainerType: string) => {
    const trainer = card("sv10-9", "", { category: "Trainer", trainerType });
    return layoutOfCard(trainer, soldLayoutOf(trainer)!).depicts;
  };
  expect(["Item", "Tool", "Supporter", "Stadium"].map(depicted)).toEqual([
    "object",
    "object",
    undefined,
    undefined,
  ]);
  // Illustration pleine carte, ou époque jamais mesurée.
  expect(soldLayoutOf(card("sv10-2", "Basic", { rarity: "Ultra Rare" }))).toBe(
    null,
  );
  expect(soldLayoutOf(card("dp1-93", "Basic"))).toBeNull();
});
