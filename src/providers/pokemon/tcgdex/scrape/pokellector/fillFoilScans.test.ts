import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { listPokemonArtFiles } from "../../disk/faceChoice";
import { pokemonPaperCardDir } from "../../disk/paperCardDisk";
import { SET_FOILS } from "../reprints/setFoils";
import { fillPokellectorFoilScans } from "./fillFoilScans";

let cardsRoot = "";
beforeEach(() => {
  cardsRoot = mkdtempSync(path.join(os.tmpdir(), "pokellector-foil-"));
});
afterEach(() => rmSync(cardsRoot, { recursive: true, force: true }));

const sets = [
  { setId: "2018sm", foilScan: { page: "p", code: "MCD8", cards: ["9"] } },
  { setId: "2021swsh" },
];
const html = `
  <img src="https://den-cards.pokellector.com/265/Pikachu.MCD8.4.24573.thumb.png">
  <img src="https://den-cards.pokellector.com/265/Dratini.MCD8.9.24574.thumb.png">`;

describe("scans Pokéllector où le foil se voit", () => {
  it("ne prend que la carte désignée, une seule fois", async () => {
    const asked: string[] = [];
    const run = () =>
      fillPokellectorFoilScans({
        sets,
        cardsRoot,
        fetchHtml: async (url) => (asked.push(url), html),
        downloadImage: async (url) => (asked.push(url), Buffer.from("png")),
      });
    expect(await run()).toEqual({ written: 1, failed: 0 });
    expect(await run()).toEqual({ written: 0, failed: 0 });
    expect(asked).toEqual([
      "p",
      "https://den-cards.pokellector.com/265/Dratini.MCD8.9.24574.png",
    ]);
    const dir = pokemonPaperCardDir({
      setId: "2018sm",
      lang: "en",
      localId: "9",
      cardsRoot,
    });
    expect(listPokemonArtFiles(dir)).toEqual(["art.pokellector.png"]);
  });

  it("compte un échec si la page ne répond pas", async () => {
    const report = await fillPokellectorFoilScans({
      sets,
      cardsRoot,
      fetchHtml: async () => null,
    });
    expect(report).toEqual({ written: 0, failed: 1 });
  });

  it("ne désigne pas 2021, dont Pokéllector n'a que la version mate", () => {
    const named = SET_FOILS.filter((set) => set.foilScan);
    expect(named.map(({ setId }) => setId)).toEqual(["2018sm"]);
  });
});
