import { describe, expect, it } from "vitest";

import type { TcgplayerGroupIndex } from "@/providers/shared/tcgplayerCatalogue/groupIndex";

import {
  findMissingYugiohSets,
  fullsetSetRegistry,
  parseEnglishPrintedCode,
} from "./missingSets";

const OBSERVED = "2026-12-25T12:00:00.000Z";

const registry = fullsetSetRegistry({
  source: "https://fullset.fr/yugioh/sets",
  observed: OBSERVED,
  game: "yugioh",
  sets: [
    {
      fullsetId: "398",
      nameFr: "Speed Duel Pack de Tournoi 7",
      nameEn: "Speed Duel Tournament Pack 7",
      ref: "STP7",
      releasedAt: "2024-04-03",
      path: "/yugioh/sets/398/speed-duel-pack-de-tournoi-7-stp7",
      iconPath: null,
      imagePath: null,
      setType: "10",
    },
  ],
});

const groups = (prefix: string): TcgplayerGroupIndex => ({
  version: 1,
  source: "https://tcgcsv.com/tcgplayer/2/groups",
  observedAt: OBSERVED,
  groups: [
    {
      groupId: 23484,
      name: "Speed Duel: Tournament Pack 7",
      abbreviation: "STP7",
      releasedAt: "2024-04-03",
      observedAt: OBSERVED,
      cards: Array.from({ length: 12 }, (_, i) => ({
        productId: 100 + i,
        number: `${prefix}${String(i + 1).padStart(3, "0")}`,
        title: `Card ${i + 1}`,
        rarity: "Common",
      })),
    },
  ],
});

describe("parseEnglishPrintedCode", () => {
  it("ne lit que les codes anglais", () => {
    expect(parseEnglishPrintedCode("SGX4-ENA03")).toEqual({
      code: "sgx4",
      number: "ena03",
    });
    expect(parseEnglishPrintedCode("AC11-DE001")).toBeNull();
  });
});

describe("findMissingYugiohSets", () => {
  it("ajoute une série que TCGplayer liste et que Fullset enregistre", () => {
    const [set] = findMissingYugiohSets({
      groups: groups("STP7-EN"),
      registry,
      knownCodes: new Set(["stp6"]),
      stored: [],
    });
    expect(set).toMatchObject({ setId: "stp7", releasedAt: "2024-04-03" });
    expect(set!.cards).toHaveLength(12);
    expect(set!.evidence[1]!.url).toBe(
      "https://fullset.fr/yugioh/sets/398/speed-duel-pack-de-tournoi-7-stp7",
    );
  });

  it("n'ajoute rien si le catalogue l'a déjà ou si les cartes sont allemandes", () => {
    const base = { registry, stored: [] };
    expect(
      findMissingYugiohSets({
        ...base,
        groups: groups("STP7-EN"),
        knownCodes: new Set(["stp7"]),
      }),
    ).toEqual([]);
    expect(
      findMissingYugiohSets({
        ...base,
        groups: groups("STP7-DE"),
        knownCodes: new Set(),
      }),
    ).toEqual([]);
  });
});
