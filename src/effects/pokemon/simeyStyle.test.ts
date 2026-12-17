import { describe, expect, it } from "vitest";

import "@/lib/foilMetaLoad.server";

import {
  loadSimeySheets,
  SIMEY_RARITY_CODES,
  simeyDemoUrl,
  simeyRarity,
  simeyStyle,
  unusedSimeyRarities,
  type SimeyCard,
  type SimeySheetFile,
} from "./simeyStyle";

const card = (over: Partial<SimeyCard>): SimeyCard => ({
  rarityCode: "Rare",
  variant: "std",
  effect: "SvHolo",
  liveSet: "sv3-5",
  ...over,
});

const tree = (id: string, rarities: string[]) => ({
  href: `/assets/pokemon/web/${id}.css`,
  scope: `sheet-${id}`,
  layers: ["card__shine", "card__glare"],
  rarities,
  maskMode: "alpha" as const,
  engraving: "asIs" as const,
  demo: `https://${id}.test`,
});
const SHEETS: SimeySheetFile = {
  version: 1,
  trees: {
    "poke-holo": tree("poke-holo", ["rare holo", "rare secret"]),
    "poke-151": tree("poke-151", ["rare holo", "ultra rare"]),
  },
};

describe("simeyRarity", () => {
  it("suit la rareté, pas l'effet", () => {
    // `SunPillar` couvre des illustrations rares, des V et des ultra rares.
    for (const [rarityCode, rarity] of [
      ["IllustrationRare", "illustration rare"],
      ["RareHoloV", "rare holo v"],
      ["UltraRare", "ultra rare"],
    ] as const) {
      expect(simeyRarity(card({ rarityCode, effect: "SunPillar" }))).toEqual({
        rarity,
        nearest: false,
      });
    }
  });

  it("donne au reverse son style, quelle que soit la rareté imprimée", () => {
    expect(
      simeyRarity(card({ variant: "ph", rarityCode: "RareHolo" })).rarity,
    ).toBe("reverse holo");
    expect(
      simeyRarity(card({ variant: "sph", rarityCode: "PokeBallRare" })).rarity,
    ).toBe("pokeball holo");
  });

  it("dit quand il ne donne que le plus proche", () => {
    expect(simeyRarity(card({ rarityCode: "BreakRare" }))).toEqual({
      rarity: "rare secret",
      nearest: true,
    });
    expect(simeyRarity(card({ rarityCode: "NeverSeen" }))).toEqual({
      rarity: "rare holo",
      nearest: true,
    });
  });
});

describe("simeyStyle", () => {
  it("prend la feuille de l'époque, sinon celle qui connaît la rareté", () => {
    const scope = (over: Partial<SimeyCard>) =>
      simeyStyle(card(over), SHEETS)?.scope;
    expect(scope({ liveSet: "sv3-5" })).toBe("sheet-poke-151");
    expect(scope({ liveSet: "swsh7" })).toBe("sheet-poke-holo");
    expect(scope({ liveSet: "sv3-5", rarityCode: "RareSecret" })).toBe(
      "sheet-poke-holo",
    );
  });

  it("porte les attributs que les sélecteurs lisent", () => {
    expect(simeyStyle(card({}), SHEETS)?.attributes).toEqual({
      "data-rarity": "rare holo",
      "data-supertype": "pokémon",
      "data-subtypes": "basic",
    });
    expect(
      simeyStyle(card({ category: "Dresseur" }), SHEETS)?.attributes[
        "data-supertype"
      ],
    ).toBe("trainer");
  });

  it("ne rend rien sans feuille", () => {
    expect(simeyStyle(card({}), null)).toBeNull();
    expect(
      simeyStyle(card({ rarityCode: "UltraRare" }), SHEETS),
    ).not.toBeNull();
    expect(simeyStyle(card({ rarityCode: "HyperRare" }), SHEETS)).toBeNull();
  });

  it("ouvre la démonstration de la bonne feuille sur la carte", () => {
    expect(
      simeyDemoUrl(simeyStyle(card({}), SHEETS)!, "Mr. Mime", SHEETS),
    ).toBe("https://poke-151.test/?poke=Mr.+Mime");
  });

  it("nomme les styles que rien n'appelle", () => {
    const extra = { ...SHEETS, trees: { x: tree("x", ["new rare"]) } };
    expect(unusedSimeyRarities(extra)).toEqual(["new rare"]);
  });

  it.skipIf(!loadSimeySheets())(
    "chaque code connu mène à un style que les vraies feuilles ont",
    () => {
      for (const rarityCode of SIMEY_RARITY_CODES) {
        expect(simeyStyle(card({ rarityCode })), rarityCode).not.toBeNull();
      }
      expect(simeyStyle(card({ variant: "ph" }))).not.toBeNull();
      expect(simeyStyle(card({ effect: "Cosmos" }))).not.toBeNull();
    },
  );
});
