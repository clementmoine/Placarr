import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  parseCardFact,
  playTextOf,
  readTcgdexCardFacts,
  syncTcgdexCardFacts,
} from "./cardFacts";
import {
  matchCameoPrints,
  parsePokemonCameos,
  readPokemonCameos,
  syncPokemonCameos,
} from "./scrape/elitefourum/cameos";
import {
  parseLimitlessStandings,
  readLimitlessDecks,
  syncLimitlessDecks,
} from "./scrape/limitless/tournamentDecks";
import {
  readPokemontcgDecks,
  syncPokemontcgDecks,
} from "./scrape/pokemontcg/decks";

let root = "";
beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), "pokemon-relation-sources-"));
  vi.stubEnv("PLACARR_DATA_DIR", root);
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

const raw = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  name: "Alakazam",
  dexId: [65],
  hp: 80,
  attacks: [{ name: "Confuse Ray", damage: "30", effect: "Flip a coin." }],
  ...over,
});

describe("fiches TCGdex", () => {
  it("donne la même empreinte au même texte, pas à d'autres PV", () => {
    const text = playTextOf(raw("base1-1"));
    expect(playTextOf(raw("base4-1", { illustrator: "X" }))).toBe(text);
    expect(playTextOf(raw("dp2-2", { hp: 100 }))).not.toBe(text);
  });

  it("ne donne pas d'empreinte à une fiche sans texte ou au texte abîmé", () => {
    expect(playTextOf(raw("a-1", { attacks: null }))).toBeNull();
    expect(
      playTextOf(raw("a-2", { attacks: [null, { name: "Psychic" }] })),
    ).toBeNull();
    expect(parseCardFact({ id: "a-3", name: null })).toBeNull();
  });

  it("garde le relevé précédent si la lecture échoue ou revient tronquée", async () => {
    await syncTcgdexCardFacts({
      fetchPage: async () => [raw("a-1"), raw("a-2"), raw("a-3")],
    });
    expect(readTcgdexCardFacts("fr")?.cards).toHaveLength(3);
    await expect(
      syncTcgdexCardFacts({ fetchPage: async () => [raw("a-1")] }),
    ).rejects.toThrow("relevé gardé");
    expect(readTcgdexCardFacts("en")?.cards).toHaveLength(3);
  });

  it("passe une fiche que le service rend vide", async () => {
    await syncTcgdexCardFacts({
      fetchPage: async () => [raw("a-1"), null, raw("a-3")],
    });
    expect(readTcgdexCardFacts("ja")?.cards.map(({ id }) => id)).toEqual([
      "a-1",
      "a-3",
    ]);
  });

  it("ne demande pas la rareté en japonais, où elle viderait des fiches", async () => {
    await syncTcgdexCardFacts({ fetchPage: async () => [raw("a-1")] });
    expect(readTcgdexCardFacts("en")?.fields).toContain("rarity");
    expect(readTcgdexCardFacts("ja")?.fields).not.toContain("rarity");
  });

  it("retient les foils des holos ordinaires, pas ceux des cartes tamponnées", () => {
    const holo = (over: object) => ({
      type: "Holo",
      size: "Standard",
      foil: null,
      stamp: null,
      ...over,
    });
    const foils = (...variants_detailed: object[]) =>
      parseCardFact(raw("a-1", { variants_detailed }))?.holoFoils;
    expect(
      foils(
        holo({ foil: "Cosmos" }),
        holo({ foil: "cosmos" }),
        holo({ foil: "Or", size: "Jumbo" }),
        holo({ foil: "league", stamp: ["staff"] }),
        holo({ type: "Reverse", foil: "energy" }),
      ),
    ).toEqual(["cosmos"]);
    expect(foils(holo({ foil: "cosmos" }), holo({}))).toEqual(["cosmos", null]);
    expect(foils(holo({}))).toBeUndefined();
  });

  it("ne relit pas un relevé récent", async () => {
    const fetchPage = vi.fn(async () => [raw("a-1")]);
    await syncTcgdexCardFacts({ fetchPage });
    await syncTcgdexCardFacts({ fetchPage, maxAgeMs: 60_000 });
    expect(fetchPage).toHaveBeenCalledTimes(3);
  });
});

describe("decks officiels", () => {
  const deck = {
    id: "d-base1-1",
    name: "Overgrowth",
    cards: [{ id: "base1-47", name: "Diglett", count: 3 }],
  };

  it("garde une série déjà relevée quand le dépôt ne répond plus", async () => {
    const first = { codes: ["base1"], fetchJson: async () => [deck] };
    expect(
      await syncPokemontcgDecks({ ...first, now: new Date("2026-12-26") }),
    ).toBe(1);
    expect(
      await syncPokemontcgDecks({
        codes: ["base1"],
        fetchJson: async () => null,
        now: new Date("2027-03-02"),
      }),
    ).toBe(1);
    expect(readPokemontcgDecks()?.sets.base1?.[0]).toMatchObject({
      name: "Overgrowth",
      url: expect.stringMatching(/\/decks\/en\/base1\.json$/),
      cards: [{ id: "base1-47", count: 3 }],
    });
  });
});

describe("decks de tournoi Limitless", () => {
  const row = (placing: number) => ({
    placing,
    player: "pseudo",
    name: "Nom Affiché",
    country: "FR",
    deck: { name: "Mega Lopunny" },
    decklist: {
      pokemon: [{ count: 2, set: "TEF", number: "128", name: "Dunsparce" }],
      energy: [{ count: 7, set: "MEE", number: "13", name: "Psychic Energy" }],
    },
  });

  it("garde le haut du classement, sans le nom ni le pays du joueur", () => {
    const decks = parseLimitlessStandings("t1", [row(1), row(9), {}]);
    expect(decks).toHaveLength(1);
    expect(decks[0]!.cards.map((card) => card.count)).toEqual([2, 7]);
    expect(decks[0]!.url).toBe(
      "https://play.limitlesstcg.com/tournament/t1/player/pseudo/decklist",
    );
    expect(JSON.stringify(decks)).not.toMatch(/Nom Affiché|"FR"/);
  });

  it("ne redemande pas un tournoi connu et garde l'acquis après un échec", async () => {
    const listed = [
      { id: "t1", name: "Un", date: "2026-12-25", players: 174 },
      { id: "t2", name: "Deux", date: "2026-12-24", players: 120 },
      { id: "t3", name: "Petit", date: "2026-12-24", players: 20 },
    ];
    let limited = true;
    const fetchJson = vi.fn(async (url: string) => {
      if (url.includes("?game=")) return listed;
      if (url.includes("t2") && limited) throw new Error("429");
      return [row(1)];
    });
    const run = () => syncLimitlessDecks({ fetchJson, delayMs: 0 });
    await expect(run()).rejects.toThrow("429");
    expect(readLimitlessDecks()?.tournaments.map(({ id }) => id)).toEqual([
      "t1",
    ]);
    limited = false;
    expect(await run()).toBe(2);
    expect(
      fetchJson.mock.calls.filter(([url]) => url.includes("/t1/")),
    ).toHaveLength(1);
    expect(fetchJson.mock.calls.some(([url]) => url.includes("/t3/"))).toBe(
      false,
    );
  });
});

describe("Pokémon visibles sur les illustrations", () => {
  const LIST = [
    "How to use this guide - 1",
    "**Base Set - January 9, 1999**  ",
    "78 - Weedle  ",
    "87 - Dugtrio (on screen), Diglett (sign, left)",
    "90 - Pikachu (maybe), ???",
    "**Brilliant Stars - February 25, 2022**",
    "TG05 - Eevee",
    "15/82 (reprint) - Meowth",
    "**XY Trainer Kit - Noivern**",
    "None",
    "3 - Zubat",
  ].join("\n");

  it("lit la série, le numéro et les noms, sans les cas douteux", () => {
    expect(parsePokemonCameos(LIST)).toEqual([
      { set: "Base Set", number: "78", pokemon: ["Weedle"] },
      { set: "Base Set", number: "87", pokemon: ["Dugtrio", "Diglett"] },
      { set: "Brilliant Stars", number: "TG05", pokemon: ["Eevee"] },
      { set: "XY Trainer Kit - Noivern", number: "3", pokemon: ["Zubat"] },
    ]);
  });

  it("retrouve le tirage, galerie comprise, sans confondre deux séries", () => {
    const print = (setId: string, localId: string) => ({
      printKey: `pokemon:${setId}-${localId}`,
      setId,
      localId,
    });
    const matched = matchCameoPrints(
      parsePokemonCameos(LIST),
      [
        { id: "base4", name: "Base Set 2" },
        { id: "base1", name: "Base Set" },
        { id: "swsh9", name: "Brilliant Stars" },
        { id: "swsh9tg", name: "Brilliant Stars Trainer Gallery" },
      ],
      [
        print("base1", "78"),
        print("base4", "87"),
        print("swsh9tg", "TG05"),
        print("tk-xy-n", "3"),
      ],
    );
    expect(matched.map(({ printKey }) => printKey)).toEqual([
      "pokemon:base1-78",
      "pokemon:swsh9tg-TG05",
      "pokemon:tk-xy-n-3",
    ]);
  });

  it("garde le relevé précédent si la liste revient vide ou tronquée", async () => {
    await syncPokemonCameos({
      fetchText: async () => LIST,
      now: new Date("2026-01-01"),
    });
    await expect(
      syncPokemonCameos({ fetchText: async () => null }),
    ).rejects.toThrow("relevé gardé");
    await expect(
      syncPokemonCameos({
        fetchText: async () => "**Base Set**\n78 - Weedle",
      }),
    ).rejects.toThrow("relevé gardé");
    expect(readPokemonCameos()?.cards).toHaveLength(4);
  });
});
