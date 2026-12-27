/**
 * Rendu CSS de secours d'un foil Pokémon.
 *
 * Le style d'une carte vient de sa rareté et d'une feuille amont
 * (`simeyStyle.ts`), que le catalogue joint à la carte. Ici, seulement ce qui
 * reste quand cette feuille manque : le balayage de la maison, ou rien pour une
 * carte sans foil.
 */

import { HOUSE_FOIL_FALLBACK_CSS_ID } from "@/core/render/foil/backend";
import type { HouseHoloShaderId } from "@/core/render/holoShadersHouse";

import { foilManifestToShader } from "./foilNames";
import { houseFoil } from "./houseFoils";

export const DEFAULT_FINISH_CSS_ID = HOUSE_FOIL_FALLBACK_CSS_ID;

/** Vernis léger à travers la gravure du tirage. */
export const ETCH_VARNISH_CSS_ID: HouseHoloShaderId = "etch";

const named = (value: string | null | undefined) => {
  const text = (value ?? "").trim();
  return text && !/^none$/i.test(text) ? text : null;
};

export function resolveCssRecipe(
  finish: string | null | undefined,
  varnish: string | null | undefined,
): { finishShaderId: string | null; varnishShaderId: string | null } {
  const name = named(finish);
  if (!name || foilManifestToShader(name) === "NonFoil") {
    return { finishShaderId: null, varnishShaderId: null };
  }
  return {
    finishShaderId: houseFoil(name)?.css ?? DEFAULT_FINISH_CSS_ID,
    varnishShaderId: named(varnish) ? ETCH_VARNISH_CSS_ID : null,
  };
}
