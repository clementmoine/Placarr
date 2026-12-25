import { describe, expect, it } from "vitest";

import {
  discoverSetsByPrintedCode,
  discoverSetsByTwoLists,
  sameSetContent,
  type SetListWitness,
  type WitnessSet,
} from "./discoverSets";

const OBSERVED = "2026-12-25T12:00:00.000Z";
const TODAY = new Date("2026-12-25T12:00:00.000Z");

const FR = [
  "Archéduc",
  "Lugulabre",
  "Superdofin",
  "Pikachu",
  "Mimiqui",
  "Lucario",
  "Brutalibré",
  "Tyranocif",
  "Absol",
  "Zoroark",
];
const EN = [
  "Decidueye",
  "Chandelure",
  "Palafin",
  "Pikachu",
  "Mimikyu",
  "Lucario",
  "Hawlucha",
  "Tyranitar",
  "Absol",
  "Zoroark",
];

function set(
  code: string,
  titles: readonly string[],
  extra: Partial<WitnessSet> = {},
): WitnessSet {
  return {
    code,
    name: code,
    url: `https://source.test/${code}`,
    cards: titles.map((title, i) => ({
      number: `${String(i + 1).padStart(3, "0")}/${titles.length}`,
      title,
      key: `${code}-${i + 1}`,
    })),
    ...extra,
  };
}

const witness = (
  sourceId: string,
  lang: string,
  sets: WitnessSet[],
): SetListWitness => ({ sourceId, lang, observedAt: OBSERVED, sets });

const translate = (title: string) => {
  const i = FR.indexOf(title);
  return i < 0 ? [] : [EN[i]!];
};

function twoLists(
  over: Partial<Parameters<typeof discoverSetsByTwoLists>[0]> = {},
) {
  return discoverSetsByTwoLists({
    left: witness("a", "fr", [set("M26", FR)]),
    right: witness("b", "en", [set("24938", EN, { releasedAt: "2026-11-06" })]),
    catalogueSets: [],
    translate,
    today: TODAY,
    ...over,
  });
}

describe("discoverSetsByTwoLists", () => {
  it("retient une série que deux sources listent carte pour carte", () => {
    const [found, ...rest] = twoLists();
    expect(rest).toEqual([]);
    expect(found).toMatchObject({
      code: "M26",
      releasedAt: "2026-11-06",
      names: { fr: "M26", en: "24938" },
    });
    expect(found!.cards[0]).toEqual({
      number: "001",
      titles: { fr: "Archéduc", en: "Decidueye" },
      keys: { a: "M26-1", b: "24938-1" },
    });
    expect(found!.evidence.map((row) => row.sourceId)).toEqual(["a", "b"]);
  });

  it("refuse une série vue par une seule source", () => {
    expect(twoLists({ right: witness("b", "en", []) })).toEqual([]);
  });

  it("refuse deux fois la même source", () => {
    expect(
      twoLists({
        right: witness("a", "en", [set("x", EN, { releasedAt: "2026-11-06" })]),
      }),
    ).toEqual([]);
  });

  it("refuse une série déjà au catalogue, même sous une autre langue", () => {
    expect(
      twoLists({
        catalogueSets: [
          {
            setId: "2026me",
            cards: EN.map((title, i) => ({ localId: String(i + 1), title })),
          },
        ],
      }),
    ).toEqual([]);
  });

  it("refuse une petite série noyée dans un groupe fourre-tout", () => {
    const misc = [...EN, ...Array.from({ length: 40 }, (_, i) => `Card ${i}`)];
    expect(
      twoLists({
        right: witness("b", "en", [
          set("misc", misc, { releasedAt: "2026-01-01" }),
        ]),
      }),
    ).toEqual([]);
  });

  it("refuse une série dont deux cartes portent le même numéro", () => {
    const left = set("TOT", FR);
    const cards = left.cards.map((card, i) =>
      i === 1 ? { ...card, number: "001/10" } : card,
    );
    expect(
      twoLists({ left: witness("a", "fr", [{ ...left, cards }]) }),
    ).toEqual([]);
  });

  it("refuse une série non datée ou pas encore sortie", () => {
    for (const releasedAt of [null, "2027-01-29"]) {
      expect(
        twoLists({
          right: witness("b", "en", [set("x", EN, { releasedAt })]),
        }),
      ).toEqual([]);
    }
  });

  it("refuse quand deux séries réclament le même jumeau", () => {
    expect(
      twoLists({
        left: witness("a", "fr", [set("M26", FR), set("M26B", FR)]),
      }),
    ).toEqual([]);
  });
});

describe("discoverSetsByPrintedCode", () => {
  const parse = (printed: string) => {
    const m = /^([A-Z0-9]+)-(EN[A-Z0-9]+)$/.exec(printed);
    return m ? { code: m[1]!, number: m[2]! } : null;
  };
  const printed = (code: string, lang = "EN", n = 12) =>
    set("23484", [], {
      name: "Tournament Pack 7",
      cards: Array.from({ length: n }, (_, i) => ({
        number: `${code}-${lang}${String(i + 1).padStart(3, "0")}`,
        title: `Card ${i + 1}`,
        key: String(i + 1),
      })),
    });
  const run = (
    sets: WitnessSet[],
    over: Partial<Parameters<typeof discoverSetsByPrintedCode>[0]> = {},
  ) =>
    discoverSetsByPrintedCode({
      list: witness("b", "en", sets),
      registry: {
        sourceId: "r",
        lang: "fr",
        observedAt: OBSERVED,
        sets: [
          {
            code: "STP7",
            name: "Pack de Tournoi 7",
            url: "https://registry.test/stp7",
            releasedAt: "2024-04-03",
          },
        ],
      },
      knownCodes: new Set(["stp6"]),
      parse,
      today: TODAY,
      ...over,
    });

  it("retient un code imprimé qu'une autre source enregistre", () => {
    const [found] = run([printed("STP7")]);
    expect(found).toMatchObject({
      code: "STP7",
      releasedAt: "2024-04-03",
      names: { en: "Tournament Pack 7", fr: "Pack de Tournoi 7" },
    });
    expect(found!.cards).toHaveLength(12);
    expect(found!.cards[0]).toMatchObject({ number: "EN001" });
  });

  it("refuse un code inconnu du registre, connu du catalogue ou d'une autre langue", () => {
    expect(run([printed("XYZ1")])).toEqual([]);
    expect(run([printed("STP7", "DE")])).toEqual([]);
    expect(run([printed("STP7")], { knownCodes: new Set(["stp7"]) })).toEqual(
      [],
    );
  });

  it("fond les raretés d'une même carte et laisse un numéro contesté vide", () => {
    const base = printed("STP7");
    const [found] = run([
      {
        ...base,
        cards: [
          ...base.cards,
          { number: "STP7-EN001", title: "Card 1 (Secret Rare)", key: "s1" },
          { number: "STP7-EN002", title: "Autre carte", key: "s2" },
        ],
      },
    ]);
    expect(found!.cards.map((card) => card.number)).toEqual(
      Array.from({ length: 12 }, (_, i) => i + 1)
        .filter((n) => n !== 2)
        .map((n) => `EN${String(n).padStart(3, "0")}`),
    );
    expect(found!.cards[0]!.titles).toEqual({ en: "Card 1" });
  });
});

describe("sameSetContent", () => {
  const cards = (titles: readonly string[]) =>
    titles.map((title, i) => ({ number: String(i + 1), title }));
  it("reconnaît une série publiée plus tard sous un autre identifiant", () => {
    expect(sameSetContent(cards(EN), cards(EN))).toBe(true);
    expect(sameSetContent(cards(EN), cards(FR))).toBe(false);
    expect(sameSetContent(cards(EN.slice(0, 5)), cards(EN))).toBe(false);
  });
});
