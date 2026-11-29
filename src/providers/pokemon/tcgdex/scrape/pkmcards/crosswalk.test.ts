import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  crosswalkCardForPrint,
  crosswalkLinksForSet,
  learnSetCrosswalk,
} from "@/providers/shared/setCrosswalk/learnSetCrosswalk";

import {
  pkmcardsCrosswalkSourceSets,
  pkmcardsTileSeriesLabel,
} from "./crosswalk";

const FIXTURES = path.join(__dirname, "fixtures");
const tiles = JSON.parse(
  readFileSync(path.join(FIXTURES, "tiles-sv-pal.json"), "utf8"),
) as { slug: string; name: string }[];
const catalogue = JSON.parse(
  readFileSync(path.join(FIXTURES, "catalogue-fr.json"), "utf8"),
) as Record<string, [string, string][]>;
const catalogueSets = Object.entries(catalogue).map(([setId, cards]) => ({
  setId,
  cards: cards.map(([localId, title]) => ({ localId, title })),
}));

describe("pkmcardsTileSeriesLabel", () => {
  it("retire le nom de la carte de la fin du slug", () => {
    expect(
      pkmcardsTileSeriesLabel(
        "sv-fr-001-platine-vainqueurs-supremes-absol",
        "Absol",
      ),
    ).toBe("platine-vainqueurs-supremes");
    expect(
      pkmcardsTileSeriesLabel(
        "sv-fr-004-ecarlate-et-violet-promos-mimiqui-ex",
        "Mimiqui EX",
      ),
    ).toBe("ecarlate-et-violet-promos");
    expect(pkmcardsTileSeriesLabel("pas-un-slug", "Absol")).toBeNull();
  });
});

describe("crosswalk pkmcards (tuiles réelles)", () => {
  const sourceSets = pkmcardsCrosswalkSourceSets(tiles, "fr");
  const crosswalk = learnSetCrosswalk({
    sourceId: "pkmcards",
    lang: "fr",
    observedAt: "2026-11-28T00:00:00.000Z",
    sourceSets,
    catalogueSets,
    // L'abréviation officielle TCGdex de pl3 est « SV » : un indice, pas une preuve.
    hints: [{ setId: "pl3", code: "sv" }],
  });

  it("l'abréviation `sv` se scinde en deux séries chez pkmcards", () => {
    const codes = sourceSets
      .map((s) => s.code)
      .filter((c) => c.startsWith("sv"));
    expect(codes.sort()).toEqual([
      "sv|ecarlate-et-violet-promos",
      "sv|platine-vainqueurs-supremes",
    ]);
  });

  it("Vainqueurs Suprêmes → pl3, promos Écarlate et Violet → svp", () => {
    expect(crosswalkLinksForSet(crosswalk, "pl3").map((l) => l.code)).toEqual([
      "sv|platine-vainqueurs-supremes",
    ]);
    expect(crosswalkLinksForSet(crosswalk, "svp").map((l) => l.code)).toEqual([
      "sv|ecarlate-et-violet-promos",
    ]);
    expect(crosswalkCardForPrint(crosswalk, "svp", "001")?.key).toBe(
      "sv-fr-001-ecarlate-et-violet-promos-poussacha",
    );
    expect(crosswalkCardForPrint(crosswalk, "pl3", "1")?.key).toBe(
      "sv-fr-001-platine-vainqueurs-supremes-absol",
    );
  });

  it("aucune promo EV ne tombe dans pl3", () => {
    const pl3Keys = crosswalk.cards
      .filter((card) => card.setId === "pl3")
      .map((card) => card.key);
    expect(pl3Keys.length).toBeGreaterThan(100);
    expect(pl3Keys.some((key) => key.includes("ecarlate-et-violet"))).toBe(
      false,
    );
  });

  it("la tuile normale l'emporte sur son Reverse Holo", () => {
    expect(crosswalkCardForPrint(crosswalk, "sv02", "001")?.key).toBe(
      "pal-fr-001-ecarlate-et-violet-evolutions-a-paldea-granivol",
    );
  });
});
