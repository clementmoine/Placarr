import { existsSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { learnPokemontcgSetCrosswalk } from "../setCrosswalks";
import {
  POKEMONTCG_SETS_URL,
  pokemontcgSetCardsUrl,
  refreshPokemontcgCardIndex,
} from "./cardIndex";
import { fillPokemontcgGapFaces } from "./fillGapFaces";

const NAMES = ["Bulbasaur", "Ivysaur", "Venusaur", "Shaymin"];

function rawCards(setId: string, names: readonly string[]) {
  return names.map((name, i) => ({
    number: String(i + 1),
    name,
    images: {
      large: `https://images.pokemontcg.io/${setId}/${i + 1}_hires.png`,
    },
  }));
}

let root: string;
beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), "ptcg-gaps-"));
  vi.stubEnv("PLACARR_DATA_DIR", path.join(root, "data"));
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

function source(total = 4) {
  const calls: string[] = [];
  const fetchJson = async (url: string) => {
    calls.push(url);
    if (url === POKEMONTCG_SETS_URL) {
      return [{ id: "sm35", name: "Shining Legends", total }];
    }
    return url === pokemontcgSetCardsUrl("sm35")
      ? rawCards("sm35", NAMES)
      : null;
  };
  return { calls, fetchJson };
}

describe("refreshPokemontcgCardIndex", () => {
  it("ne relit un set que s'il a grandi ou vieilli", async () => {
    const first = source();
    const index = await refreshPokemontcgCardIndex({
      fetchJson: first.fetchJson,
      now: new Date("2026-12-24T00:00:00Z"),
    });
    expect(index?.sets[0]?.cards).toHaveLength(4);
    expect(first.calls).toHaveLength(2);

    const again = source();
    await refreshPokemontcgCardIndex({
      fetchJson: again.fetchJson,
      now: new Date("2026-12-25T00:00:00Z"),
    });
    expect(again.calls).toEqual([POKEMONTCG_SETS_URL]);

    const grown = source(5);
    await refreshPokemontcgCardIndex({
      fetchJson: grown.fetchJson,
      now: new Date("2026-12-25T00:00:00Z"),
    });
    expect(grown.calls).toHaveLength(2);

    const old = source(5);
    await refreshPokemontcgCardIndex({
      fetchJson: old.fetchJson,
      now: new Date("2027-02-25T00:00:00Z"),
    });
    expect(old.calls).toHaveLength(2);
  });

  it("garde l'index précédent quand la liste est injoignable", async () => {
    await refreshPokemontcgCardIndex({ fetchJson: source().fetchJson });
    const kept = await refreshPokemontcgCardIndex({
      fetchJson: async () => null,
    });
    expect(kept?.sets.map((set) => set.code)).toEqual(["sm35"]);
  });
});

describe("fillPokemontcgGapFaces", () => {
  async function loadCrosswalk() {
    const index = await refreshPokemontcgCardIndex({
      fetchJson: source().fetchJson,
    });
    return (
      learnPokemontcgSetCrosswalk({
        index,
        catalogueSets: [
          {
            setId: "sm3.5",
            cards: NAMES.map((title, i) => ({ localId: String(i + 1), title })),
          },
        ],
        abbrHints: [],
        persist: false,
      })?.crosswalk ?? null
    );
  }
  const face = (lang: string, set: string, n: string) =>
    path.join(root, "cards", lang, set, n, "art.pokemontcg.png");

  it("pose le scan du set rattaché par son contenu, laisse le reste vide", async () => {
    const urls: string[] = [];
    const report = await fillPokemontcgGapFaces({
      cardsRoot: path.join(root, "cards"),
      prints: [
        {
          printKey: "pokemon:sm3.5-2",
          setId: "sm3.5",
          localId: "2",
          lang: "en",
        },
        {
          printKey: "pokemon:sm3.5-2",
          setId: "sm3.5",
          localId: "2",
          lang: "fr",
        },
        { printKey: "pokemon:mfb-1", setId: "mfb", localId: "1", lang: "en" },
      ],
      loadCrosswalk,
      downloadImage: async (url) => {
        urls.push(url);
        return Buffer.alloc(600, 1);
      },
    });
    expect(report).toEqual({ prints: 2, written: 1, unmapped: 1, failed: 0 });
    expect(urls).toEqual(["https://images.pokemontcg.io/sm35/2_hires.png"]);
    expect(existsSync(face("fr", "sm3.5", "002"))).toBe(false);
  });

  it("compte un scan absent en échec, sans fichier", async () => {
    const report = await fillPokemontcgGapFaces({
      cardsRoot: path.join(root, "cards"),
      prints: [
        {
          printKey: "pokemon:sm3.5-1",
          setId: "sm3.5",
          localId: "1",
          lang: "en",
        },
      ],
      loadCrosswalk,
      downloadImage: async () => null,
    });
    expect(report).toMatchObject({ written: 0, failed: 1 });
    expect(existsSync(path.join(root, "cards"))).toBe(false);
  });

  it("ne lit pas la source quand rien ne manque", async () => {
    const load = vi.fn(loadCrosswalk);
    await fillPokemontcgGapFaces({ prints: [], loadCrosswalk: load });
    expect(load).not.toHaveBeenCalled();
  });
});
