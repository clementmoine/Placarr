import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { writeDiscoveredSets } from "@/providers/shared/setCrosswalk/discoveredSetStore";
import type { TcgplayerGroup } from "@/providers/shared/tcgplayerCatalogue/groupIndex";

import {
  discoveredCardUrl,
  discoveredLocalId,
  discoveredPokemonSets,
  isUnpublishedDiscoveredSet,
  storeJapaneseSets,
  writeDiscoveredSetPrints,
} from "./discoveredSets";
import {
  completeTcgdexSet,
  lookupTcgdexSearchRow,
  resetTcgdexIndexCache,
  writeTcgdexSet,
} from "./indexStore";
import type { JapaneseSet } from "./japaneseGroups";
import { planJapaneseSets, printedSetTotal, uniqueCards } from "./japaneseSets";
import type { LimitlessJaSet } from "./scrape/limitless/japaneseSets";
import { loadPokemonCatalogueSets } from "./scrape/setCrosswalks";

const NAMES: [string, string][] = [
  ["ツタージャ", "Snivy"],
  ["ジャノビー", "Servine"],
  ["ジャローダ", "Serperior"],
  ["ポカブ", "Tepig"],
  ["チャオブー", "Pignite"],
  ["エンブオー", "Emboar"],
];
const NOW = "2026-12-29T00:00:00.000Z";

const listed = (
  code: string,
  over: Partial<LimitlessJaSet> = {},
): LimitlessJaSet => ({
  code,
  name: "ホワイトコレクション",
  nameEn: "White Collection",
  releasedAt: "2010-12-17",
  observedAt: NOW,
  cards: NAMES.map(([title], i) => ({ number: String(i + 1), title })),
  ...over,
});

const group = (over: Partial<TcgplayerGroup> = {}): TcgplayerGroup => ({
  groupId: 23894,
  name: "BW1: White Collection",
  abbreviation: "BW1",
  releasedAt: "2010-12-17",
  observedAt: NOW,
  cards: NAMES.map(([, title], i) => ({
    productId: 500 + i,
    number: `00${i + 1}/006`,
    title,
    rarity: null,
  })),
  ...over,
});

const plan = (over: Partial<Parameters<typeof planJapaneseSets>[0]>) =>
  planJapaneseSets({
    listed: [listed("BW1w")],
    groups: [group()],
    catalogue: [],
    observedAt: NOW,
    today: new Date(NOW),
    ...over,
  });

describe("séries japonaises à ajouter", () => {
  it("ajoute une série que deux sources attestent, sous un code à elle", () => {
    const { added, unattested } = plan({});
    expect(unattested).toEqual([]);
    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({
      setId: "bw1w-ja",
      code: "BW1w",
      names: { ja: "ホワイトコレクション" },
      releasedAt: "2010-12-17",
    });
    expect(added[0]!.cards[0]).toEqual({
      number: "001",
      titles: { ja: "ツタージャ", en: "Snivy" },
      keys: { limitless: "1", tcgplayer: "500" },
    });
    expect(added[0]!.evidence.map((row) => row.sourceId)).toEqual([
      "limitless",
      "tcgplayer",
    ]);
  });

  it("laisse dehors une série citée par Limitless seul", () => {
    const result = plan({ groups: [] });
    expect(result.added).toEqual([]);
    expect(result.unattested).toEqual(["BW1w"]);
  });

  it("laisse dehors une série pas encore sortie", () => {
    expect(plan({ today: new Date("2010-12-01") }).added).toEqual([]);
  });

  it("complète une série du catalogue sans la doubler", () => {
    const held: JapaneseSet = {
      setId: "bw1-blanc",
      code: "bw1-blanc",
      releasedAt: "2010-12-17",
      cards: NAMES.slice(0, 5).map(([title], i) => ({
        localId: `00${i + 1}`,
        title,
      })),
    };
    const result = plan({ catalogue: [held] });
    expect(result.added).toEqual([]);
    expect(result.completed).toEqual([
      {
        setId: "bw1-blanc",
        code: "BW1w",
        cards: [{ localId: "006", title: "エンブオー", key: "6" }],
      },
    ]);
  });
});

describe("cartes d'une liste", () => {
  it("compte une reverse listée à part avec sa carte", () => {
    const cards = uniqueCards([
      { number: "1", title: "ナゾノクサ" },
      { number: "1r", title: "ナゾノクサ" },
      { number: "22a", title: "ポケモンいれかえ" },
      { number: "R", title: "基本炎エネルギー" },
    ]);
    expect(cards.map((card) => card.localId)).toEqual(["001", "022A", "FIR"]);
  });

  it("écarte un numéro porté par deux cartes différentes", () => {
    expect(
      uniqueCards([
        { number: "1", title: "ナゾノクサ" },
        { number: "1", title: "クサイハナ" },
      ]),
    ).toEqual([]);
  });
});

describe("total imprimé", () => {
  // S4a : 326 cartes, imprimées « 010/190 » (relevé dans l'app le 2026-12-29).
  it("vient des numéros vendus, pas du nombre de cartes", () => {
    expect(printedSetTotal(group(), 10)).toBe(6);
  });

  it("reste vide pour une promo ou une liste trop courte", () => {
    const promo = group({
      cards: [{ productId: 1, number: "002/S-P", title: "X", rarity: null }],
    });
    expect(printedSetTotal(promo, 1)).toBeNull();
    expect(printedSetTotal(group(), 48)).toBeNull();
    expect(printedSetTotal(undefined, 1)).toBeNull();
  });
});

describe("écriture au catalogue", () => {
  let root = "";
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "placarr-ja-"));
    vi.stubEnv("PLACARR_DATA_DIR", root);
    // Sans relevé à lui, le test lirait celui de la dernière Sync.
    writeDiscoveredSets("pokemon", []);
  });
  afterEach(() => {
    resetTcgdexIndexCache();
    vi.unstubAllEnvs();
    fs.rmSync(root, { recursive: true, force: true });
  });

  it("range les cartes, et garde la série quand la source se tait", async () => {
    const [set] = storeJapaneseSets(plan({}).added);
    expect(await writeDiscoveredSetPrints(set!, set!.code, 4)).toBe(6);
    expect(
      lookupTcgdexSearchRow("pokemon:bw1w.ja-001", { language: "ja" })
        ?.setOfficialCount,
    ).toBe(4);
    expect(discoveredCardUrl("bw1w-ja", "001")).toBe(
      "https://limitlesstcg.com/cards/jp/BW1w/1",
    );
    expect(loadPokemonCatalogueSets("ja")).toEqual([
      expect.objectContaining({ setId: "bw1w-ja" }),
    ]);
    expect(isUnpublishedDiscoveredSet("BW1w-ja")).toBe(true);
    expect(discoveredLocalId("bw1w-ja", "6")).toBe("006");
    storeJapaneseSets([]);
    expect(discoveredPokemonSets().map((row) => row.setId)).toEqual([
      "bw1w-ja",
    ]);
  });

  it("n'écrase rien en complétant une série", () => {
    writeTcgdexSet({
      set: {
        setId: "m-p",
        lang: "ja",
        name: "メガ プロモカード",
        serieName: null,
        releasedAt: null,
        totalCount: 1,
        officialCount: 1,
      },
      prints: [
        {
          printKey: "pokemon:m.p-001",
          setId: "m-p",
          localId: "001",
          providerId: "M-P-001",
          imageBaseUrl: "https://assets.example/1",
        },
      ],
      titles: [
        {
          printKey: "pokemon:m.p-001",
          lang: "ja",
          name: "チコリータ",
          setName: "メガ プロモカード",
          serieName: null,
        },
      ],
    });
    const card = (localId: string, name: string) => ({
      printKey: `pokemon:m.p-${localId}`,
      localId,
      name,
      providerId: `MP-${localId}`,
    });
    expect(
      completeTcgdexSet({
        setId: "m-p",
        lang: "ja",
        cards: [card("001", "autre"), card("002", "ラプラスex")],
      }),
    ).toBe(1);
    expect(loadPokemonCatalogueSets("ja")[0]?.cards).toEqual([
      { localId: "001", title: "チコリータ" },
      { localId: "002", title: "ラプラスex" },
    ]);
  });
});
