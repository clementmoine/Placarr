import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import "@/lib/foilMetaLoad.server";
import { packShadersDir } from "@/lib/packPaths";

import { sharedMotifStems } from "./materials";
import {
  LIVE_MOTIFS,
  loadSimeySheets,
  SIMEY_RARITY_CODES,
  simeyDemoUrl,
  simeyRarity,
  simeyStyle,
  simeyStyleForBundle,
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

const REVERSE: SimeySheetFile = {
  version: 1,
  trees: {
    "poke-151": tree("poke-151", ["rare holo", "reverse holo", "ultra rare"]),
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

  it("suit le motif imprimé sur la carte avant sa rareté", () => {
    expect(simeyRarity(card({ rarityCode: "C", variant: "mph" }))).toEqual({
      rarity: "masterball holo",
      nearest: false,
    });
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

  it.skipIf(Object.keys(sharedMotifStems("CrackedIce")).length === 0)(
    "met les images TCG Live là où Simey est générique",
    () => {
      const style = (over: Partial<SimeyCard>) =>
        simeyStyle(card(over), REVERSE)!;
      const rainbow = style({ variant: "ph", effect: "Rainbow" });
      const beam = style({ variant: "ph", effect: "SunBeam" });
      expect(rainbow.layers).toEqual([
        "card__shine",
        "foil-accent",
        "card__glare",
      ]);
      // Deux reverses d'effets différents ne se ressemblent plus.
      expect(rainbow.accent?.spectrum).not.toBe(beam.accent?.spectrum);

      const ice = style({ effect: "CrackedIce" });
      expect(ice.layers).toEqual(["foil-accent", "card__glare"]);
      expect(ice.accent?.motif?.size).toBe("76.92% 76.92%");
      // Un style propre à la rareté n'est pas touché.
      expect(
        style({ rarityCode: "UltraRare", effect: "CrackedIce" }).accent,
      ).toBeUndefined();
    },
  );

  it.skipIf(!existsSync(packShadersDir("pokemon")))(
    "relève les répétitions de motif encore écrites dans le shader",
    () => {
      for (const [effect, { field, repeat }] of Object.entries(LIVE_MOTIFS)) {
        const frag = readFileSync(
          path.join(packShadersDir("pokemon"), `${effect}.frag`),
          "utf8",
        );
        expect(frag, effect).toContain(`texture(${field},`);
        const scales = [
          ...frag.matchAll(/vs_TEXCOORD0\.xy\w* \* vec\d\(([^)]+)\)/g),
        ]
          .map((match) => match[1]!.split(",").map((n) => +(+n).toFixed(3)))
          .map(([x, y]) => `${x} ${y}`);
        expect(scales, effect).toContain(repeat.join(" "));
      }
    },
  );

  it("laisse la gravure porter le motif d'une Ball gravée", () => {
    const rarity = (engraved: boolean) =>
      simeyRarity(card({ variant: "mph", rarityCode: "C", engraved })).rarity;
    expect(rarity(true)).toBe("reverse holo");
    expect(rarity(false)).toBe("masterball holo");
  });

  it.skipIf(!loadSimeySheets())(
    "écarte la gravure d'une variante qui n'en a pas",
    () => {
      const engraving = (etchTex?: string | null) =>
        simeyStyleForBundle({
          bundleId: "sv8-5_fr_001",
          variant: "ph",
          effect: "FlatSilver",
          etchTex,
        })?.engraving;
      expect(engraving("sv8-5_etch_sph_fr_001")).toBe("asIs");
      expect(engraving(null)).toBe("none");
    },
  );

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
