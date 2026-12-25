/**
 * McDonald's 2026 : connu de PokéCardex et de TCGplayer, absent de TCGdex
 * (relevé le 2026-12-25). Titres réels des deux sources.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CrosswalkCatalogueSet } from "@/providers/shared/setCrosswalk/learnSetCrosswalk";
import { writeDiscoveredSets } from "@/providers/shared/setCrosswalk/discoveredSetStore";
import type {
  SetListWitness,
  WitnessSet,
} from "@/providers/shared/setCrosswalk/discoverSets";

const CARDS: [string, string][] = [
  ["Archéduc", "Decidueye"],
  ["Lugulabre", "Chandelure"],
  ["Superdofin", "Palafin"],
  ["Pikachu", "Pikachu"],
  ["Mimiqui", "Mimikyu"],
  ["Lucario", "Lucario"],
  ["Brutalibré", "Hawlucha"],
  ["Tyranocif", "Tyranitar"],
  ["Absol", "Absol"],
  ["Zoroark", "Zoroark"],
  ["Métalosse", "Metagross"],
  ["Jirachi", "Jirachi"],
  ["Évoli", "Eevee"],
  ["Ronflex", "Snorlax"],
  ["Moumouton", "Wooloo"],
];
const OBSERVED = "2026-12-25T12:00:00.000Z";

const list = (
  sourceId: string,
  lang: string,
  side: 0 | 1,
  set: Partial<WitnessSet>,
): SetListWitness => ({
  sourceId,
  lang,
  observedAt: OBSERVED,
  sets: [
    {
      code: "x",
      url: "https://source.test",
      cards: CARDS.map((titles, i) => ({
        number: `${String(i + 1).padStart(3, "0")}/015`,
        title: titles[side],
        key: String(730416 + i),
      })),
      ...set,
    },
  ],
});

/** Les mêmes Pokémon ailleurs au catalogue, sous d'autres numéros. */
const catalogue = (side: 0 | 1): CrosswalkCatalogueSet[] => [
  {
    setId: "sv01",
    cards: CARDS.map((titles, i) => ({
      localId: String(i + 101),
      title: titles[side],
    })),
  },
];

const find = async (stored = [] as never[]) => {
  const { findDiscoveredPokemonSets } = await import("./discoveredSets");
  return findDiscoveredPokemonSets({
    list: list("pokecardex", "fr", 0, {
      code: "M26",
      name: "Promo McDonald's 2026",
    }),
    witness: list("tcgplayer", "en", 1, {
      code: "24938",
      name: "McDonald's Promos 2026",
      releasedAt: "2026-11-06",
    }),
    catalogueFr: catalogue(0),
    catalogueEn: catalogue(1),
    stored,
    today: new Date(OBSERVED),
  });
};

let root = "";
beforeEach(() => {
  vi.resetModules();
  root = fs.mkdtempSync(path.join(os.tmpdir(), "discovered-"));
  vi.stubEnv("PLACARR_DATA_DIR", root);
});
afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, { recursive: true, force: true });
});

describe("séries Pokémon découvertes", () => {
  it("retrouve McDonald's 2026 sous son code imprimé", async () => {
    const [set, ...rest] = await find();
    expect(rest).toEqual([]);
    expect(set).toMatchObject({
      setId: "m26",
      releasedAt: "2026-11-06",
      names: { fr: "Promo McDonald's 2026", en: "McDonald's Promos 2026" },
    });
    expect(set!.cards).toHaveLength(15);
  });

  it("garde l'identifiant quand TCGdex publie enfin la série", async () => {
    writeDiscoveredSets("pokemon", await find());
    const { adoptPublishedTcgdexSet } = await import("./discoveredSets");
    const { canonicalTcgdexSetId, tcgdexApiCardIdCandidates, tcgdexApiSetId } =
      await import("./localSetIds");
    const cards = CARDS.map(([title], i) => ({ number: String(i + 1), title }));

    expect(
      adoptPublishedTcgdexSet({
        remoteSetId: "me09",
        lang: "fr",
        cards: cards.map((card) => ({ ...card, title: "Autre" })),
      }),
    ).toBeNull();
    expect(
      adoptPublishedTcgdexSet({ remoteSetId: "2026me", lang: "fr", cards }),
    ).toBe("m26");
    expect(canonicalTcgdexSetId("2026me")).toBe("m26");
    expect(tcgdexApiSetId("m26")).toBe("2026me");

    // `1` chez TCGdex, `001` sur la carte : la clé rangée ne change pas.
    const { printKeyFromTcgdexIds } = await import("./fetch");
    expect(printKeyFromTcgdexIds("2026me", "1")).toBe("pokemon:m26-001");
    expect(tcgdexApiCardIdCandidates("m26", "001")).toContain("2026me-1");
  });

  it("donne le produit TCGplayer d'une carte découverte", async () => {
    writeDiscoveredSets("pokemon", await find());
    const { discoveredTcgplayerId } = await import("./discoveredSets");
    expect(discoveredTcgplayerId("m26", "008")).toBe(730423);
    expect(discoveredTcgplayerId("sv01", "008")).toBeNull();
  });
});
