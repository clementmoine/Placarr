import { describe, expect, it } from "vitest";

import { assertCardRelations } from "@/providers/shared/cardCatalogue/relationsStore";

import {
  buildLorcanaRelations,
  namesCitedIn,
  type LorcanaRelationCard,
} from "./cardRelations";

const card = (
  id: number,
  setCode: string,
  number: number,
  name: string,
  version: string | null,
  extra: Partial<LorcanaRelationCard> = {},
): LorcanaRelationCard => ({
  id,
  setCode,
  number,
  name,
  version,
  fullName: version ? `${name} - ${version}` : name,
  type: "Character",
  color: "Amber",
  story: "Frozen",
  subtypes: ["Storyborn", "Hero"],
  fullText: "",
  allowedInFormats: { Core: { allowed: false }, Infinity: { allowed: true } },
  ...extra,
});

const en = [
  card(1, "1", 42, "Elsa", "Spirit of Winter", {
    enchantedId: 2,
    reprintedAsIds: [3],
    colors: ["Amethyst", "Steel"],
    color: "Amethyst-Steel",
  }),
  card(2, "1", 207, "Elsa", "Spirit of Winter", { baseId: 1 }),
  card(3, "9", 50, "Elsa", "Spirit of Winter", { reprintOfId: 1 }),
  card(4, "2", 5, "Anna", "Braving the Storm", {
    fullText:
      "If you have a character\nnamed Elsa in play. Shift 3 (characters named Anna.)",
  }),
  card(5, "4", 44, "Flotsam & Jetsam", "Entangling Eels", {
    names: ["Flotsam", "Jetsam"],
  }),
  card(6, "4", 60, "Ursula", "Deceiver", {
    fullText: "Search for a card named Dinglehopper or Flotsam.",
  }),
  card(8, "7", 1, "Moana", "Adventurer", { promoIds: [9] }),
  card(9, "7", 26, "Vaiana", "Adventurer", { baseId: 8, promoGrouping: "P2" }),
  card(10, "1", 14, "Moana", "Of Motunui"),
  card(7, "1", 32, "Dinglehopper", null, { type: "Item", subtypes: [] }),
];
const fr = en.map((entry) => ({
  ...entry,
  ...(entry.name === "Elsa"
    ? { fullName: "Elsa - Esprit de l'hiver", color: "Améthyste-Acier" }
    : {}),
  ...(entry.name === "Elsa" ? { colors: ["Améthyste", "Acier"] } : {}),
  type: entry.type === "Item" ? "Objet" : "Personnage",
  subtypes: (entry.subtypes as string[]).map((t) =>
    t === "Hero" ? "Héros" : t,
  ),
  story: "La Reine des neiges",
}));

const row = (
  printKey: string,
  name: string,
  version: string | null,
  over = {},
) => ({
  printKey,
  setCode: printKey.split(":")[1]!.split("-")[0]!,
  number: printKey.split("-")[1]!,
  fullName: version ? `${name} - ${version}` : name,
  name,
  color: "Amber",
  story: null,
  cardType: "Character",
  subtypesJson: null,
  ...over,
});

const relations = buildLorcanaRelations({
  en: { observed: "2026-12-26T00:00:00.000Z", cards: en },
  fr,
  decks: {
    observed: "2026-12-25T00:00:00.000Z",
    decks: [
      {
        code: "S1-1",
        url: "https://lorcanajson.org/files/current/en/decks/deckdata.S1-1.json",
        name: { en: "The Heart of Magic", fr: "Cœur de la Magie" },
        type: { en: "Starter Deck" },
        // Deux tirages de la même Elsa, et une carte hors catalogue.
        cards: [
          { id: "1", amount: 20 },
          { id: "3", amount: 8 },
          { id: "4", amount: 4 },
          { id: "999", amount: 2 },
        ],
      },
      {
        code: "G1-3",
        url: "https://lorcanajson.org/files/current/en/decks/deckdata.G1-3.json",
        name: { en: "Reward Pack 1" },
        type: { en: "Gateway" },
        cards: [{ id: "1", amount: 18 }],
      },
    ],
  },
  catalogue: [
    row("lorcana:1-42", "Elsa", "Spirit of Winter"),
    row("lorcana:1-207", "Elsa", "Spirit of Winter"),
    row("lorcana:9-50", "Elsa", "Spirit of Winter"),
    row("lorcana:2-5", "Anna", "Braving the Storm"),
    row("lorcana:4-44", "Flotsam & Jetsam", "Entangling Eels"),
    row("lorcana:4-60", "Ursula", "Deceiver"),
    row("lorcana:1-32", "Dinglehopper", null, { cardType: "Item" }),
    row("lorcana:7-1", "Moana", "Adventurer"),
    row("lorcana:7-26-p2", "Vaiana", "Adventurer"),
    row("lorcana:1-14", "Moana", "Of Motunui"),
    // Connus du seul Lorcast.
    row("lorcana:p2-38", "Elsa", '"Spirit of Winter"'),
    row("lorcana:coconut-1", "Elsa & Anna", "Sisters"),
  ],
});
const find = (kind: string, key: string) =>
  relations.groups.filter((group) => group.kind === kind && group.key === key);

describe("buildLorcanaRelations", () => {
  it("rend un contrat valide", () => {
    expect(() => assertCardRelations(relations)).not.toThrow();
  });

  it("réunit les fiches reliées et garde à part le rapprochement par nom", () => {
    expect(
      find("card", "elsa-spirit-of-winter").map((group) => [
        group.proof.basis,
        group.prints,
      ]),
    ).toEqual([
      ["source", ["lorcana:1-42", "lorcana:1-207", "lorcana:9-50"]],
      ["deduced", ["lorcana:p2-38"]],
    ]);
  });

  it("traduit les libellés par la fiche française du même identifiant", () => {
    expect(find("card", "elsa-spirit-of-winter")[0]!.label.fr).toBe(
      "Elsa - Esprit de l'hiver",
    );
    expect(find("ink", "steel")[0]!.label).toEqual({
      fr: "Acier",
      en: "Steel",
    });
    expect(find("trait", "hero")[0]!.label.fr).toBe("Héros");
    expect(find("story", "frozen")[0]!.label.fr).toBe("La Reine des neiges");
  });

  it("donne ses deux personnages à une carte double", () => {
    expect(find("character", "flotsam")[0]!.prints).toEqual(["lorcana:4-44"]);
    expect(find("character", "jetsam")[0]!.prints).toEqual(["lorcana:4-44"]);
    expect(find("character", "flotsam-jetsam")).toEqual([]);
    expect(
      find("character", "anna").map((g) => [g.proof.basis, g.prints]),
    ).toEqual([
      ["source", ["lorcana:2-5"]],
      ["deduced", ["lorcana:coconut-1"]],
    ]);
  });

  it("réunit les deux noms d'un même personnage", () => {
    expect(find("character", "vaiana")).toEqual([]);
    expect(find("character", "moana")[0]!.prints).toEqual([
      "lorcana:7-1",
      "lorcana:7-26-p2",
      "lorcana:1-14",
    ]);
  });

  it("ne garde que les formats où la carte est permise", () => {
    expect(find("format", "core")).toEqual([]);
    expect(find("format", "infinity")[0]!.prints).toHaveLength(10);
  });

  it("relie les cartes citées, sans le personnage de la carte elle-même", () => {
    expect(
      relations.links!.map((link) => [
        link.from.key,
        link.to.kind,
        link.to.key,
      ]),
    ).toEqual([
      ["anna-braving-the-storm", "character", "elsa"],
      ["ursula-deceiver", "card", "dinglehopper"],
      ["ursula-deceiver", "character", "flotsam"],
    ]);
  });
});

describe("decks Lorcana", () => {
  it("compte par carte et laisse dehors les paquets de récompense", () => {
    expect(relations.decks).toHaveLength(1);
    expect(relations.decks![0]).toMatchObject({
      key: "lorcanajson-s1-1",
      name: { fr: "Cœur de la Magie" },
      cards: [
        { card: "elsa-spirit-of-winter", quantity: 28 },
        { card: "anna-braving-the-storm", quantity: 4 },
      ],
      proof: { observedAt: "2026-12-25T00:00:00.000Z" },
    });
  });
});

describe("namesCitedIn", () => {
  const names = ["Mr. Incredible", "Robin Hood", "Robin", "Jetsam", "Flotsam"];
  it.each([
    ["one of your characters named Mr. Incredible.)", ["Mr. Incredible"]],
    ["a character named Robin Hood, draw", ["Robin Hood"]],
    ["characters named Flotsam or Jetsam", ["Flotsam", "Jetsam"]],
    ["characters named both Flotsam and Jetsam", ["Flotsam", "Jetsam"]],
    ["a character named Robinson", []],
    ["Name a card, then reveal", []],
  ])("%s", (text, expected) => {
    expect(namesCitedIn(text, names)).toEqual(expected);
  });
});
