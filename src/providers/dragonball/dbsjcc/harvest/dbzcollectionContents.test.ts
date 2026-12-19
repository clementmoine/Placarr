import { describe, expect, it } from "vitest";

import {
  mergeDbzcContentCards,
  normalizeDbzcDistributionChannel,
} from "./dbzcollectionContents";

describe("normalizeDbzcDistributionChannel", () => {
  it("maps booster / shared / themed decks", () => {
    expect(normalizeDbzcDistributionChannel("Booster", "part1")).toBe(
      "booster",
    );
    expect(normalizeDbzcDistributionChannel("Deck", "part1")).toBe(
      "deck:shared:part1",
    );
    expect(normalizeDbzcDistributionChannel("Deck ennemis", "part1")).toBe(
      "deck:ennemis:part1",
    );
    expect(normalizeDbzcDistributionChannel("Deck saiyans", "part1")).toBe(
      "deck:super-saiyans:part1",
    );
    expect(normalizeDbzcDistributionChannel("Deck super saiyan", "part1")).toBe(
      "deck:super-saiyans:part1",
    );
    expect(
      normalizeDbzcDistributionChannel("Deck ennemis et saiyans", "part1"),
    ).toBe("deck:shared:part1");
    expect(
      normalizeDbzcDistributionChannel("Deck l'éveil de gohan", "part2"),
    ).toBe("deck:eveil-de-gohan:part2");
    expect(normalizeDbzcDistributionChannel("Deck ruban rouge", "part2")).toBe(
      "deck:ruban-rouge:part2",
    );
    expect(
      normalizeDbzcDistributionChannel("Deck résistance et planète", "part5"),
    ).toBe("deck:shared:part5");
    expect(
      normalizeDbzcDistributionChannel("Starter nouvelle épreuve", "part8"),
    ).toBe("deck:nouvelle-epreuve:part8");
    expect(normalizeDbzcDistributionChannel("Deck résistence", "part5")).toBe(
      "deck:resistance:part5",
    );
  });
});

describe("mergeDbzcContentCards", () => {
  const row = (setCode: string, cardId: string, otherInfo: string) => ({
    cardId,
    setCode,
    printed: null,
    number: null,
    printKey: null,
    name: null,
    rarity: null,
    otherInfo,
    channel: normalizeDbzcDistributionChannel(otherInfo, setCode),
  });

  it("replaces re-read sets and keeps the others", () => {
    const merged = mergeDbzcContentCards(
      [row("part1", "51", "Booster"), row("part2", "300", "Deck")],
      [row("part1", "51", "Booster"), row("part1", "52", "Booster")],
    );
    expect(merged.cards.map((c) => `${c.setCode}:${c.cardId}`)).toEqual([
      "part2:300",
      "part1:51",
      "part1:52",
    ]);
    expect(merged.otherInfoCounts).toEqual({ Deck: 1, Booster: 2 });
    expect(merged.channelCounts).toEqual({
      "deck:shared:part2": 1,
      booster: 2,
    });
  });

  it("keeps the whole ledger when nothing was re-read", () => {
    const previous = [row("part1", "51", "Booster")];
    expect(mergeDbzcContentCards(previous, []).cards).toEqual(previous);
  });
});
