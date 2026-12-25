import { describe, expect, it } from "vitest";

import type { DiscoveredSet } from "./discoverSets";
import {
  matchDiscoveredSet,
  mergeDiscoveredSets,
  type StoredDiscoveredSet,
} from "./discoveredSetStore";

const found = (code: string, titles: readonly string[]): DiscoveredSet => ({
  code,
  names: { fr: code },
  releasedAt: "2026-11-06",
  cards: titles.map((title, i) => ({
    number: String(i + 1).padStart(3, "0"),
    titles: { fr: title },
    keys: {},
  })),
  evidence: [],
});

const TITLES = Array.from({ length: 10 }, (_, i) => `Carte ${i + 1}`);

describe("mergeDiscoveredSets", () => {
  it("range la série sous son code imprimé, sans écraser un set du catalogue", () => {
    const merged = mergeDiscoveredSets(
      [],
      [found("M26", TITLES), found("ME01", TITLES)],
      new Set(["me01"]),
    );
    expect(merged.map((set) => set.setId)).toEqual(["m26"]);
  });

  it("rafraîchit une série connue sans perdre son rattachement", () => {
    const stored: StoredDiscoveredSet = {
      ...found("M26", TITLES.slice(0, 3)),
      setId: "m26",
      primaryId: "2026me",
    };
    const [set] = mergeDiscoveredSets(
      [stored],
      [found("M26", TITLES)],
      new Set(["m26"]),
    );
    expect(set!.cards).toHaveLength(10);
    expect(set!.primaryId).toBe("2026me");
  });

  it("garde une série que la passe n'a pas revue", () => {
    const stored = { ...found("M26", TITLES), setId: "m26" };
    expect(mergeDiscoveredSets([stored], [], new Set())).toEqual([stored]);
  });
});

describe("matchDiscoveredSet", () => {
  const stored = [{ ...found("M26", TITLES), setId: "m26" }];
  const cards = TITLES.map((title, i) => ({ number: String(i + 1), title }));

  it("reconnaît la série publiée plus tard par la source principale", () => {
    expect(matchDiscoveredSet(stored, { lang: "fr", cards })?.setId).toBe(
      "m26",
    );
  });

  it("ne rattache ni un autre contenu, ni une langue non attestée, ni deux fois", () => {
    const other = cards.map((card) => ({ ...card, title: `${card.title}0 x` }));
    expect(matchDiscoveredSet(stored, { lang: "fr", cards: other })).toBeNull();
    expect(matchDiscoveredSet(stored, { lang: "de", cards })).toBeNull();
    expect(
      matchDiscoveredSet([{ ...stored[0]!, primaryId: "x" }], {
        lang: "fr",
        cards,
      }),
    ).toBeNull();
  });
});
