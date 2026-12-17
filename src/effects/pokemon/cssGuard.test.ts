import { describe, expect, it } from "vitest";

import "@/effects";
import { getEffectPack } from "@/core/render/foil";
import { holoShader } from "@/core/render/holoShaders";
import { HOUSE_HOLO_SHADER_IDS } from "@/core/render/holoShadersHouse";

import { resolveCssRecipe } from "./cssRecipes";
import { POKEMON_FOIL_NAMES } from "./foilNames";
import { POKEMON_EFFECT_PACK_ID } from "./index";

describe("CSS Pokémon sans feuille amont", () => {
  it("laisse une carte sans foil telle quelle", () => {
    for (const finish of ["NonFoil", "", "None", null]) {
      expect(resolveCssRecipe(finish, "Etch"), String(finish)).toEqual({
        finishShaderId: null,
        varnishShaderId: null,
      });
    }
  });

  it("ne dessine qu'un style de la maison, jamais une recette de Lorcana", () => {
    /*
      Les styles de Lorcana sont des textures photographiées par son éditeur :
      ils décrivent ses foils et aucun autre.
    */
    const pack = getEffectPack(POKEMON_EFFECT_PACK_ID)!;
    const foils = POKEMON_FOIL_NAMES.filter((name) => name !== "NonFoil");
    for (const finish of [...foils, "holo", "reverse", "jamais imprimé"]) {
      const { finishShaderId, varnishShaderId } = pack.resolveCss(
        finish,
        "HighGloss",
      );
      expect(HOUSE_HOLO_SHADER_IDS, finish).toContain(finishShaderId);
      expect(HOUSE_HOLO_SHADER_IDS, finish).toContain(varnishShaderId);
      // L'identifiant survit à l'aller-retour carte → face.
      expect(holoShader(finishShaderId)!.id, finish).toBe(finishShaderId);
    }
  });
});
