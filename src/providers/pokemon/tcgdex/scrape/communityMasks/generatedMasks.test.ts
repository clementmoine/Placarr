import { expect, it } from "vitest";

import {
  foilMask,
  MASK_FRAME,
  needsSubject,
} from "@/providers/shared/cardFoilMask/foilMask";

import { existsPlain, patternOfCard } from "./communitySources";
import { isGeneratedHolo, layoutOfCard } from "./generatedSources";

const at = (mask: Uint8Array, x: number, y: number) =>
  mask[y * MASK_FRAME.width + x];
const card = (id: string, name: string, stage = "Basic") => ({
  id,
  name,
  stage,
  category: "Pokemon",
  rarity: "Rare Holo",
});
const LV_X = {
  ...card("dp1-121", "Infernape", "LEVEL-UP"),
  rarity: "Rare Holo LV.X",
};
const foilAround = (subject: Uint8Array, of: ReturnType<typeof card>) =>
  foilMask(layoutOfCard(of), subject);
const subjectCrop = (of: ReturnType<typeof card>) => layoutOfCard(of).window;
const emptySubject = (of: ReturnType<typeof card>) => {
  const [left, top, right, bottom] = subjectCrop(of);
  return new Uint8Array((right - left) * (bottom - top));
};

it("ne retient que les holos ordinaires des séries à détourer", () => {
  expect(isGeneratedHolo(card("dp1-4", "Infernape"))).toBe(true);
  for (const other of [
    { ...card("dp1-103", "Turtwig"), rarity: "Common" },
    { ...card("dp1-4", "Infernape"), category: "Trainer" },
    { ...card("dp1-4", "Infernape"), rarity: undefined },
    card("base1-4", "Charizard"),
  ]) {
    expect(isGeneratedHolo(other)).toBe(false);
  }
});

it("fait briller la fenêtre, pas le Pokémon", () => {
  const subject = emptySubject(card("dp1-1", "Dialga"));
  const [left, top, right] = subjectCrop(card("dp1-1", "Dialga"));
  subject[(250 - top) * (right - left) + 300 - left] = 255;
  const mask = foilAround(subject, card("dp1-1", "Dialga"));
  expect(at(mask, 300, 250)).toBe(0);
  expect(at(mask, 301, 250)).toBe(255);
  expect(at(mask, 10, 10)).toBe(0);
});

it("laisse mats l'étiquette, la pastille et le portrait", () => {
  const basic = foilAround(
    emptySubject(card("pl2-1", "Flygon")),
    card("pl2-1", "Flygon"),
  );
  const evolved = foilAround(
    emptySubject(card("pl2-1", "Flygon")),
    card("pl2-1", "Flygon", "Stage2"),
  );
  const gymLeader = foilAround(
    emptySubject(card("pl2-1", "Flygon")),
    card("pl2-1", "Lucario GL"),
  );
  // Étiquette NIVEAU 2, plus longue que BASE.
  expect([at(basic, 200, 85), at(evolved, 200, 85)]).toEqual([255, 0]);
  expect([at(basic, 80, 120), at(evolved, 80, 120)]).toEqual([255, 0]);
  expect([at(basic, 517, 390), at(gymLeader, 517, 390)]).toEqual([255, 0]);
});

it("fait briller la fenêtre et le bord d'une LV.X, pas ce qui les sépare", () => {
  const subject = emptySubject(LV_X);
  const [left, top, right] = subjectCrop(LV_X);
  subject[(300 - top) * (right - left) + 200 - left] = 255;
  const mask = foilAround(subject, LV_X);
  expect([at(mask, 200, 300), at(mask, 5, 300), at(mask, 5, 800)]).toEqual([
    0, 255, 255,
  ]);
  expect(at(mask, 30, 300)).toBe(0);
  expect(at(mask, 300, 700)).toBe(0);
  expect(at(mask, 300, 250)).toBe(255);
});

it("inverse le détourage quand le Pokémon brille", () => {
  const delta = card("ex13-102", "Gyarados Star");
  const subject = emptySubject(delta);
  const [left, top, right] = subjectCrop(delta);
  const lit = (x: number, y: number) => {
    subject[(y - top) * (right - left) + x - left] = 255;
  };
  lit(300, 200);
  lit(50, 380);
  const mask = foilAround(subject, delta);
  expect(at(mask, 300, 200)).toBe(255);
  expect(at(mask, 301, 200)).toBe(0);
  expect(at(mask, 5, 600)).toBe(255);
  // Sous la pastille.
  expect(at(mask, 50, 380)).toBe(0);
});

it("fait briller le corps d'une carte reverse, sans rien détourer", () => {
  const shiny = card("dp7-SH1", "Drifloon");
  expect(needsSubject(layoutOfCard(shiny))).toBe(false);
  expect(needsSubject(layoutOfCard(card("dp1-1", "Dialga")))).toBe(true);
  const mask = foilMask(layoutOfCard(shiny));
  expect([at(mask, 300, 600), at(mask, 300, 250), at(mask, 5, 600)]).toEqual([
    255, 0, 0,
  ]);
});

it("fait briller toute la surface d'une LÉGENDE, sans rien détourer", () => {
  const half = { ...card("hgss1-113", "Lugia LEGEND"), rarity: "LEGEND" };
  expect(isGeneratedHolo(half)).toBe(true);
  expect(needsSubject(layoutOfCard(half))).toBe(false);
  expect(foilMask(layoutOfCard(half)).every((value) => value === 255)).toBe(
    true,
  );
});

it("ne prend chez POP que les cartes vues brillantes, bord compris pour un ex", () => {
  const armaldo = { ...card("pop1-16", "Armaldo ex"), rarity: "Rare" };
  const mudkip = { ...card("pop4-11", "Mudkip"), rarity: "Common" };
  expect(isGeneratedHolo(armaldo)).toBe(true);
  expect(isGeneratedHolo({ ...card("pop1-17", "Tyranitar ex") })).toBe(false);
  expect(at(foilAround(emptySubject(armaldo), armaldo), 5, 400)).toBe(255);
  expect(at(foilAround(emptySubject(mudkip), mudkip), 5, 400)).toBe(0);
  expect(patternOfCard("pop4-11")).toBe("Cosmos");
  expect(existsPlain("pop4-11")).toBe(true);
  expect(existsPlain("np-5")).toBe(false);
});

it("cite les promos une à une et prend tous les Unown", () => {
  const promo = (id: string) => ({ ...card(id, "Mudkip"), rarity: "Promo" });
  expect(isGeneratedHolo(promo("np-5"))).toBe(true);
  expect(isGeneratedHolo(promo("np-4"))).toBe(false);
  expect(isGeneratedHolo({ ...card("exu-A", "Unown"), rarity: "Rare" })).toBe(
    true,
  );
});
