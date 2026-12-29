import { describe, expect, it } from "vitest";

import type { TcgplayerGroup } from "@/providers/shared/tcgplayerCatalogue/groupIndex";

import {
  matchJapaneseGroups,
  tcgplayerTitle,
  type JapaneseSet,
} from "./japaneseGroups";

/** Deux decks réels de 2023 dont TCGplayer a interverti les codes. */
const NAMES: [string, string][] = [
  ["ホゲータ", "Fuecoco"],
  ["デンリュウ", "Ampharos"],
  ["クワッス", "Quaxly"],
  ["ミミッキュ", "Mimikyu"],
  ["モンスターボール", "Poke Ball"],
  ["ネモ", "Nemona"],
];

const set = (
  setId: string,
  order: number[],
  over: Partial<JapaneseSet> = {},
): JapaneseSet => ({
  setId,
  code: setId,
  releasedAt: "2023-01-20",
  cards: order.map((i, at) => ({
    localId: String(at + 1).padStart(3, "0"),
    title: NAMES[i]![0],
  })),
  ...over,
});

const group = (
  groupId: number,
  abbreviation: string | null,
  order: number[],
  over: Partial<TcgplayerGroup> = {},
): TcgplayerGroup => ({
  groupId,
  name: `Groupe ${groupId}`,
  abbreviation,
  releasedAt: "2023-01-20",
  observedAt: "2026-12-29T00:00:00.000Z",
  cards: order.map((i, at) => ({
    productId: groupId * 100 + at,
    number: `${String(at + 1).padStart(3, "0")}/006`,
    title: NAMES[i]![1],
    rarity: null,
  })),
  ...over,
});

/** Série sûre, qui apprend le lexique. */
const LEXICON = [0, 1, 2, 3, 4, 5];

describe("série japonaise → série TCGplayer", () => {
  it("croit les titres avant le code quand la source les a intervertis", () => {
    const matches = matchJapaneseGroups(
      [
        set("sv1s", LEXICON),
        set("svaw", [2, 3, 0, 1, 5, 4]),
        set("sval", [1, 0, 3, 2, 4, 5]),
      ],
      [
        group(1, "SV1S", LEXICON),
        group(2, "svAW", [1, 0, 3, 2, 4, 5]),
        group(3, "svAL", [2, 3, 0, 1, 5, 4]),
      ],
    );
    expect(matches.get("svaw")?.groupId).toBe(3);
    expect(matches.get("sval")?.groupId).toBe(2);
  });

  it("ne relie pas deux decks aux mêmes numéros que rien ne départage", () => {
    const unknown = set("inconnu", LEXICON, {
      cards: LEXICON.map((_, at) => ({
        localId: String(at + 1),
        title: `未知${at}`,
      })),
    });
    const matches = matchJapaneseGroups(
      [unknown],
      [group(1, null, LEXICON), group(2, null, [5, 4, 3, 2, 1, 0])],
    );
    expect(matches.size).toBe(0);
  });

  it("accepte une liste identique et seule de sa semaine", () => {
    const badTitles = set("pcg5", LEXICON, {
      cards: LEXICON.map((_, at) => ({
        localId: String(at + 1),
        title: `traduit${at}`,
      })),
    });
    const match = matchJapaneseGroups([badTitles], [group(1, null, LEXICON)]);
    expect(match.get("pcg5")?.products.get("1")?.title).toBe("Fuecoco");
  });

  it("n'attribue pas le produit d'une version parallèle", () => {
    const cards = group(1, "SV1S", LEXICON).cards;
    const match = matchJapaneseGroups(
      [set("sv1s", LEXICON)],
      [
        group(1, "SV1S", LEXICON, {
          cards: [
            {
              productId: 999,
              number: "001/006",
              title: "Fuecoco (Master Ball Pattern)",
              rarity: null,
            },
            ...cards,
          ],
        }),
      ],
    );
    expect(match.get("sv1s")?.products.get("001")?.productId).toBe(100);
  });

  it("nettoie le titre d'une promo", () => {
    expect(tcgplayerTitle("Lapras ex - 002/M-P (GYM)")).toBe("Lapras ex");
    expect(tcgplayerTitle("Celebi & Venusaur-GX")).toBe("Celebi & Venusaur-GX");
  });
});
