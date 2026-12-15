import { describe, expect, it } from "vitest";

import {
  buyProductToContentsSource,
  toContentsTree,
} from "./sealedContentsTree";

describe("toContentsTree", () => {
  it("maps a Lorcana booster to random ×1", () => {
    expect(
      toContentsTree({
        kind: "booster",
        behavior: "random_pack",
        cardsPerPack: 12,
        packsContained: 1,
        randomPoolScope: "set",
      }),
    ).toEqual([
      {
        kind: "random",
        packs: 1,
        cardsPerPack: 12,
        pool: "set",
      },
    ]);
  });

  it("maps blister pack_container ×1 like a unit pack", () => {
    expect(
      toContentsTree({
        kind: "blister",
        behavior: "pack_container",
        cardsPerPack: 12,
        packsContained: 1,
        randomPoolScope: "none",
        printsArePreview: true,
        printKeys: ["a", "b", "c"],
      }),
    ).toEqual([
      {
        kind: "random",
        packs: 1,
        cardsPerPack: 12,
        pool: "set",
      },
    ]);
  });

  it("maps a display to random ×24", () => {
    expect(
      toContentsTree({
        kind: "display",
        behavior: "pack_container",
        cardsPerPack: 12,
        packsContained: 24,
        randomPoolScope: "none",
      }),
    ).toEqual([
      {
        kind: "random",
        packs: 24,
        cardsPerPack: 12,
        pool: "set",
      },
    ]);
  });

  it("maps gift box to fixed promo + random packs", () => {
    expect(
      toContentsTree({
        kind: "collector_box",
        behavior: "mixed_bundle",
        guaranteedPrints: [{ printKey: "lorcana:5-6-p3", qty: 1 }],
        cardsPerPack: 12,
        packsContained: 5,
        randomPoolScope: "none",
      }),
    ).toEqual([
      { kind: "fixed", prints: [{ printKey: "lorcana:5-6-p3", qty: 1 }] },
      { kind: "random", packs: 5, cardsPerPack: 12, pool: "set" },
    ]);
  });

  it("maps Naruto duopack to random ×2", () => {
    expect(
      toContentsTree({
        kind: "multipack",
        behavior: "mixed_bundle",
        cardsPerPack: 8,
        packsContained: 2,
        randomPoolScope: "none",
      }),
    ).toEqual([{ kind: "random", packs: 2, cardsPerPack: 8, pool: "set" }]);
  });

  it("maps Naruto starter to fixed prints", () => {
    expect(
      toContentsTree({
        kind: "deck",
        behavior: "known_bundle",
        contentsKnown: true,
        printKeys: ["naruto:ni-1", "naruto:ni-2"],
        randomPoolScope: "none",
      }),
    ).toEqual([
      {
        kind: "fixed",
        prints: [{ printKey: "naruto:ni-1" }, { printKey: "naruto:ni-2" }],
      },
    ]);
  });

  it("maps tin packsBySet to one random node per set", () => {
    expect(
      toContentsTree({
        kind: "tin",
        behavior: "mixed_bundle",
        cardsPerPack: 8,
        packsBySet: { s1: 1, s2: 1 },
        randomPoolScope: "none",
        guaranteedPrints: [{ printKey: "naruto:ni-promo" }],
      }),
    ).toEqual([
      { kind: "fixed", prints: [{ printKey: "naruto:ni-promo" }] },
      {
        kind: "random",
        packs: 1,
        cardsPerPack: 8,
        pool: "set",
        setId: "s1",
      },
      {
        kind: "random",
        packs: 1,
        cardsPerPack: 8,
        pool: "set",
        setId: "s2",
      },
    ]);
  });

  it("maps pack-découverte to sku children", () => {
    expect(
      toContentsTree({
        kind: "deck_bundle",
        behavior: "mixed_bundle",
        guaranteedProducts: [
          { slug: "starter-a", qty: 1 },
          { slug: "starter-b", qty: 1 },
          { slug: "booster-s1", qty: 2 },
        ],
      }),
    ).toEqual([
      { kind: "sku", slug: "starter-a", qty: 1 },
      { kind: "sku", slug: "starter-b", qty: 1 },
      { kind: "sku", slug: "booster-s1", qty: 2 },
    ]);
  });

  it("maps Gateway / 2-player starter structureUnits without inventing lottery", () => {
    expect(
      toContentsTree({
        kind: "coffret",
        behavior: "mixed_bundle",
        randomPoolScope: "none",
        structureUnits: [
          { label: "Starting decks", count: 2, cardsEach: 30 },
          { label: "Reward packs", count: 4, cardsEach: 18 },
        ],
      }),
    ).toEqual([
      {
        kind: "units",
        label: "Starting decks",
        count: 2,
        cardsEach: 30,
      },
      {
        kind: "units",
        label: "Reward packs",
        count: 4,
        cardsEach: 18,
      },
    ]);
    expect(
      toContentsTree({
        structureUnits: [
          { label: "Ready-to-play decks", count: 2, cardsEach: 60 },
        ],
      }),
    ).toEqual([
      {
        kind: "units",
        label: "Ready-to-play decks",
        count: 2,
        cardsEach: 60,
      },
    ]);
  });

  it("ignores shop preview tiles on non-known_bundle", () => {
    expect(
      toContentsTree({
        kind: "trove",
        behavior: "mixed_bundle",
        printsArePreview: true,
        printKeys: Array.from({ length: 15 }, (_, i) => `p${i}`),
        cardsPerPack: 12,
        packsContained: 8,
        randomPoolScope: "none",
      }),
    ).toEqual([{ kind: "random", packs: 8, cardsPerPack: 12, pool: "set" }]);
  });

  it("does not re-emit packsContained lottery when composition SKUs are present", () => {
    expect(
      toContentsTree({
        kind: "trove",
        behavior: "mixed_bundle",
        cardsPerPack: 12,
        packsContained: 8,
        randomPoolScope: "none",
        guaranteedProducts: [
          { slug: "booster-a", qty: 3 },
          { slug: "booster-b", qty: 3 },
          { slug: "booster-c", qty: 2 },
        ],
      }),
    ).toEqual([
      { kind: "sku", slug: "booster-a", qty: 3 },
      { kind: "sku", slug: "booster-b", qty: 3 },
      { kind: "sku", slug: "booster-c", qty: 2 },
    ]);
  });
});

describe("buyProductToContentsSource", () => {
  it("round-trips packSize / packsInContainer", () => {
    expect(
      buyProductToContentsSource({
        kind: "display",
        behavior: "pack_container",
        packSize: 12,
        packsInContainer: 24,
        randomPoolScope: "none",
      }),
    ).toMatchObject({
      cardsPerPack: 12,
      packsContained: 24,
    });
  });
});
