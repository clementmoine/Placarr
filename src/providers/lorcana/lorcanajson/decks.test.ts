import { describe, expect, it } from "vitest";

import { mergeLorcanaDecks } from "./decks";

describe("mergeLorcanaDecks", () => {
  it("réunit les langues d'un même code et écarte les listes vides", () => {
    const cards = [
      { id: 12, amount: 2 },
      { id: null, amount: 1 },
      { id: 13, amount: 0 },
    ];
    expect(
      mergeLorcanaDecks({
        fr: { "S1-1": { name: "Cœur de la Magie", type: "Deck", cards } },
        en: {
          "S1-1": { name: "The Heart of Magic", type: "Starter Deck", cards },
          "S1-2": { name: "Vide", cards: [] },
        },
      }),
    ).toEqual([
      {
        code: "S1-1",
        url: "https://lorcanajson.org/files/current/en/decks/deckdata.S1-1.json",
        name: { fr: "Cœur de la Magie", en: "The Heart of Magic" },
        type: { fr: "Deck", en: "Starter Deck" },
        cards: [{ id: "12", amount: 2 }],
      },
    ]);
  });
});
