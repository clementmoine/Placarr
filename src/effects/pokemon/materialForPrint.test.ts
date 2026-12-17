/**
 * Chemin produit du WebGL : le nom de la feuille Live et la `printKey` suffisent
 * à poser le laminé que le manifeste de la carte nomme (`_cc`).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FOIL_META_KEYS, resetFoilMetaCache } from "@/lib/foilMetaLoad";

import { laminateForPrint } from "./laminates";
import * as liveFoilMasks from "./liveFoilMasks";
import * as resolveEffect from "./resolveEffect";

import { pokemonPaperEffectPack } from "./index";

const LAMINATES = {
  version: 1,
  source: "test",
  read: ["me5_fr", "rsv10-5_fr"],
  cards: {
    "me5_fr_045::std": { foil: "SunPillar", plate: "TEX_SouthernCross" },
    "rsv10-5_fr_001::sph": { foil: "FlatSilver", plate: "TEX_SVPokeBall" },
    "rsv10-5_fr_001::mph": { foil: "FlatSilver", plate: "TEX_SVMasterBall" },
  },
};

function fakeResolution(
  overrides: Partial<resolveEffect.PaperEffectResolution> = {},
): resolveEffect.PaperEffectResolution {
  return {
    shader: "SunPillar",
    variant: "std",
    confidence: "exact",
    source: "tcglive-bundle",
    maskTex: null,
    cardTex: null,
    etchTex: null,
    coldFoilTex: null,
    bundle: "me5_fr_045",
    ...overrides,
  };
}

function materialFor(
  name: string,
  resolution: Partial<resolveEffect.PaperEffectResolution>,
  foilMask?: string,
) {
  vi.spyOn(resolveEffect, "resolveEffectForPrintKey").mockReturnValue(
    fakeResolution(resolution),
  );
  return pokemonPaperEffectPack.materialForPrint!(name, {
    printKey: "pokemon:me05.5-045",
    finish: "holo",
    ...(foilMask ? { foilMask } : {}),
  })!;
}

describe("laminé d'un tirage", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    resetFoilMetaCache();
    const g = globalThis as typeof globalThis & {
      __PLACARR_FOIL_META__?: Record<string, unknown>;
    };
    g.__PLACARR_FOIL_META__ = {
      [FOIL_META_KEYS.laminates]: LAMINATES,
      [FOIL_META_KEYS.liveFoilMasks]: { "me5_fr_045::std": "CastAndCure" },
    };
  });
  afterEach(() => resetFoilMetaCache());

  it("lie la plaque du manifeste et allume le laminé", () => {
    expect(
      pokemonPaperEffectPack.materialForPrint!("SunPillar")?.floats._UseCCFoil,
    ).not.toBe(1);
    const m = materialFor("SunPillar", {});
    expect(m.floats._UseCCFoil).toBe(1);
    expect(m.textures._CCPatternTex?.file).toBe("TEX_SouthernCross.webp");
  });

  it("une carte sans plaque n'a pas de laminé", () => {
    const m = materialFor("SunPillar", { bundle: "me5_fr_046" });
    expect(m.floats._UseCCFoil).not.toBe(1);
    expect(m.textures._CCPatternTex).toBeUndefined();
  });

  it("la plaque blanche dit laquelle des trois versions est affichée", () => {
    const ball = (maskTex: string) =>
      materialFor("FlatSilver", {
        shader: "FlatSilver",
        bundle: "rsv10-5_fr_001",
        maskTex,
      }).textures._CCPatternTex?.file;
    expect(ball("rsv10-5_wp_sph_fr_001")).toBe("TEX_SVPokeBall.webp");
    expect(ball("mask-mph.webp")).toBe("TEX_SVMasterBall.webp");
    expect(ball("rsv10-5_wp_ph_fr_001")).toBeUndefined();
    expect(
      laminateForPrint({ bundleId: "RSV10-5_fr_001", variant: "sph" }),
    ).toBe("TEX_SVPokeBall");
  });

  it("une série non relue garde l'état du catalogue Live", () => {
    vi.spyOn(liveFoilMasks, "resolveLiveFoilMaskOverride").mockReturnValue(
      "CastAndCure",
    );
    const plate = (bundle: string) =>
      materialFor("SunPillar", { bundle }).textures._CCPatternTex?.file;
    expect(plate("zsv10-5_fr_004")).toBe("TEX_SouthernCross.webp");
    // Relue sans plaque : le manifeste prime sur l'état du catalogue.
    expect(plate("me5_fr_004")).toBeUndefined();
  });

  it("un état imposé par l'appelant prime sur la carte", () => {
    const m = materialFor("SunPillar", {}, "None");
    expect(resolveEffect.resolveEffectForPrintKey).not.toHaveBeenCalled();
    expect(m.floats._UseCCFoil).not.toBe(1);
  });
});
