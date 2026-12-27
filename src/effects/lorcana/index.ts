import type { EffectPackModule } from "@/core/render/foil/types";
import { registerEffectPack } from "@/core/render/foil/backend";

import { resolveCssRecipe } from "./cssRecipes";
import {
  lorcanaMaterial,
  lorcanaMaterialForPrint,
  listLorcanaMaterialNames,
} from "./manifest";
import {
  parseMaterialName,
  resolveMaterial,
  resolveMaterialName,
} from "./resolveMaterial";

export const LORCANA_EFFECT_PACK_ID = "lorcana";
export const LORCANA_CARD_BACK_URL = "/assets/lorcana/backs/en";
/**
 * Opaque full-face foil plate — last-resort CSS coverage when an attested
 * Lorcast fill has no greyscale art facsimile yet.
 */
export const LORCANA_FULL_FOIL_MASK_URL = "/assets/lorcana/full_foil_mask.webp";

/** Solid full-face plate only — hand-authored `mask.attested.webp` drives WebGL. */
export function isLorcanaCssOnlyFoilMask(maskUrl: string): boolean {
  return maskUrl === LORCANA_FULL_FOIL_MASK_URL;
}

const APP_SOURCE = {
  name: "Application Disney Lorcana TCG",
  url: "https://play.google.com/store/apps/details?id=com.ravensburger.disney.lorcana",
};
const SITE_SOURCE = {
  name: "Site des cartes Disney Lorcana",
  url: "https://cards.disneylorcana.com/fr-FR/",
};

export { faceQuarterTurnsForLorcanaPrint } from "./faceOrientation";

/** CSS = site Lorcana ; WebGL = app TCG Unity — `docs/foil_effects.md`. */
export const lorcanaEffectPack: EffectPackModule = {
  id: LORCANA_EFFECT_PACK_ID,
  label: "Lorcana",
  blurb: "CSS site + WebGL app",
  assetBase: "/assets/lorcana",
  cardBackUrl: LORCANA_CARD_BACK_URL,
  fallbackFoilMaskUrl: LORCANA_FULL_FOIL_MASK_URL,
  isCssOnlyFoilMask: isLorcanaCssOnlyFoilMask,
  resolveMaterial: (finish, varnish) => resolveMaterial(finish, varnish),
  resolveMaterialForPrint: (finish, varnish, opts) => {
    const name = resolveMaterialName(finish, varnish);
    return name ? lorcanaMaterialForPrint(name, opts) : null;
  },
  resolveCss: (finish, varnish) => resolveCssRecipe(finish, varnish),
  foilSource: (_name, { backend }) =>
    backend === "webgl" ? APP_SOURCE : SITE_SOURCE,
  listMaterials: () => listLorcanaMaterialNames(),
  material: (name) => lorcanaMaterial(name),
  materialForPrint: (name, opts) => lorcanaMaterialForPrint(name, opts),
  parseMaterialName,
};

registerEffectPack(lorcanaEffectPack);
