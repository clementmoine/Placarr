import { expect, it } from "vitest";

import { addSoldFoils, type SoldFoilPrint } from "./soldFoils";

const foil = (finish: string, material = finish, over = {}) => ({
  finish,
  material,
  langs: ["en"],
  sourceUrl: "https://www.tcgplayer.com/product/1",
  ...over,
});
const print = (over: Partial<SoldFoilPrint>): SoldFoilPrint => ({
  finishes: ["normal"],
  foils: [foil("Sequin")],
  ...over,
});
const look = (over = {}) => ({
  finishes: ["normal", "live-std"],
  finishShaders: { "live-std": "Cosmos" } as Record<string, string>,
  finishFoilMaskUrls: { "live-std": "/holo.webp" } as Record<string, string>,
  finishSheets: {},
  variantImageUrls: { "live-std": "/art.webp" } as Record<string, string>,
  ...over,
});
const context = {
  language: "en",
  live: true,
  sheetOf: (material: string) =>
    material === "Sequin" ? null : ({ scope: material } as never),
};

it("propose le second foil avec le masque officiel de la holo", () => {
  const card = look();
  addSoldFoils(card, print({}), context);
  expect(card.finishes).toEqual(["normal", "live-std", "Sequin"]);
  expect(card.finishShaders.Sequin).toBe("Sequin");
  expect(card.finishFoilMaskUrls.Sequin).toBe("/holo.webp");
  expect(card.variantImageUrls.Sequin).toBe("/art.webp");
});

it("ne propose pas deux fois le même motif, ni un foil d'une autre langue", () => {
  const card = look();
  addSoldFoils(card, print({ foils: [foil("Cosmos")] }), context);
  addSoldFoils(card, print({}), { ...context, language: "fr" });
  expect(card.finishes).toEqual(["normal", "live-std"]);
});

const reverseOnly = () =>
  look({
    finishes: ["normal", "holo", "reverse"],
    finishShaders: { holo: "FlatSilver", reverse: "FlatSilver" },
    finishFoilMaskUrls: { holo: "/ph.webp", reverse: "/ph.webp" },
    variantImageUrls: {},
  });

it("rend à la holo son vrai motif quand elle empruntait celui de la reverse", () => {
  const card = reverseOnly();
  addSoldFoils(
    card,
    print({ foils: [foil("Cosmos", "Cosmos", { sole: true })], mask: "/cut" }),
    context,
  );
  expect(card.finishes).toEqual(["normal", "holo", "reverse"]);
  expect(card.finishShaders).toEqual({ holo: "Cosmos", reverse: "FlatSilver" });
  expect(card.finishFoilMaskUrls).toEqual({
    holo: "/cut",
    reverse: "/ph.webp",
  });
});

it("ne prend jamais le masque de la reverse, ni celui d'une autre image", () => {
  const card = reverseOnly();
  addSoldFoils(card, print({}), context);
  addSoldFoils(card, print({ mask: "/cut" }), { ...context, live: false });
  expect(card.finishes).toEqual(["normal", "holo", "reverse"]);
});

it("garde la finition d'un exemplaire sans choix noté", () => {
  const single = look({
    finishes: ["holo"],
    finishShaders: { holo: "Cosmos" },
    finishFoilMaskUrls: { holo: "/holo.webp" },
  });
  expect(addSoldFoils(single, print({}), context)).toBe("holo");
  expect(addSoldFoils(look(), print({}), context)).toBeNull();
});
