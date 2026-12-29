import { describe, expect, it, vi } from "vitest";

const { calls, ok, tally } = vi.hoisted(() => {
  const calls: string[] = [];
  const ok = (name: string, value: unknown) => async () => {
    calls.push(name);
    return value;
  };
  const tally = {
    written: 0,
    skipped: 0,
    failed: 0,
    unmapped: 0,
    ambiguous: 0,
    prints: 0,
    tried: 0,
    sets: [],
    langs: [],
  };
  return { calls, ok, tally };
});

vi.mock("./faces", () => ({
  fillMcdnGalleryFaces: vi.fn(async () => {
    throw new Error("ENOENT mcdn-gallery.json");
  }),
  fillPkmcardsFaces: ok("pkmcards", tally),
  fillPokemonComMcdoFaces: ok("pokemoncom", []),
  fillPokemontcgIoFacesForSet: ok("pokemontcg", tally),
  fillTcgdexCatalogueFaces: ok("tcgdex", tally),
  fillTcgplayerMcdo2023: ok("tcgplayer", tally),
  POKEMONTCG_IO_LANGS: ["en"],
  POKEMONTCG_MCDO_STEMS: { "2022swsh": "mcd22" },
}));
vi.mock("./mcdo/lists", () => ({
  pokemonMcdoLists: { refresh: ok("listes", []) },
}));
vi.mock("./coleka/scrapeColekaPokemonFaces", () => ({
  harvestColekaMcdoFaces: ok("coleka", []),
}));
vi.mock("./tcgdexMcdoPrices", () => ({
  harvestTcgdexMcdoPrices: vi.fn(async () => {
    throw new Error("prix indisponibles");
  }),
}));
vi.mock("./alamedyang/fillJaFaces", () => ({
  fillAlamedyangJaFaces: ok("alamedyang", tally),
}));
vi.mock("./cardnexus/fillFaces", () => ({
  fillPokemonCardnexusFaces: ok("cardnexus", tally),
}));
vi.mock("./checkedScans", () => ({
  fillCheckedScans: ok("checkedScans", { ...tally, waitingSources: [] }),
}));
vi.mock("./dittobase/fillJaFaces", () => ({
  fillDittobaseJaFaces: ok("dittobase", tally),
}));
vi.mock("./limitless/fillJaFaces", () => ({
  fillLimitlessJaFaces: ok("limitlessJa", tally),
}));
vi.mock("./limitless/fillPocketFaces", () => ({
  fillLimitlessPocketMissingFaces: ok("pocket", tally),
}));
vi.mock("./pokecardex/fillGapFaces", () => ({
  fillPokecardexGapFaces: ok("pokecardexGaps", tally),
}));
vi.mock("./pokecardex/fillJaFaces", () => ({
  fillPokecardexJaFaces: ok("pokecardexJa", tally),
}));
vi.mock("./pokecardex/fillMcdo", () => ({
  fillPokecardexMcdoFaces: ok("pokecardex", []),
}));
vi.mock("./pokecardex/fillSets", () => ({
  fillPokecardexRetailFaces: ok("retail", []),
}));
vi.mock("./pokemontcg/fillGapFaces", () => ({
  fillPokemontcgGapFaces: ok("pokemontcgGaps", tally),
}));
vi.mock("./pokellector/fillFoilScans", () => ({
  fillPokellectorFoilScans: async () => ({ written: 0, failed: 0 }),
}));
vi.mock("./pokellector/fillJaFaces", () => ({
  fillPokellectorJaFaces: ok("pokellector", tally),
}));
vi.mock("./reprints/syncJapaneseFoils", () => ({
  syncJapaneseFoils: ok("japaneseFoils", {
    finishes: 0,
    foils: 0,
    refused: 0,
  }),
}));
vi.mock("./tcgplayer/fillGapFaces", () => ({
  fillTcgplayerGapFaces: ok("tcgplayerGaps", tally),
}));
vi.mock("./trainers/fillJaFaces", () => ({
  fillTrainersJaFaces: ok("trainers", tally),
}));
vi.mock("@/providers/pokemon/tcgdex/indexStore", () => ({
  syncTcgdexPrintAssetsFromDisk: vi.fn(() => {
    calls.push("index");
    return 0;
  }),
}));

import { runPokemonPaperFacesHarvest } from "./paperFacesHarvest";

describe("runPokemonPaperFacesHarvest", () => {
  it("une source en échec n'arrête qu'elle-même et paraît au compte rendu", async () => {
    const report = await runPokemonPaperFacesHarvest({ cardsRoot: "/tmp/x" });
    expect(report.mcdn).toBeNull();
    expect(report.failures.map((f) => f.source)).toEqual([
      "pokemon.com encyclopédie",
      "TCGdex prix McDonald's",
    ]);
    expect(calls).toEqual(
      expect.arrayContaining([
        "tcgdex",
        "pokemoncom",
        "coleka",
        "pkmcards",
        "trainers",
        "tcgplayerGaps",
        "checkedScans",
      ]),
    );
    expect(calls.at(-1)).toBe("index");
  });
});
