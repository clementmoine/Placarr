/**
 * Pack d'effets Yu-Gi-Oh! — catalogue only, pas de dump foil. Le reflet est
 * celui de la maison ; la Sync pose sur chaque carte le masque de sa rareté.
 * Pas de masque de secours : sans zone attestée, une carte reste mate.
 */
import { defineCatalogueOnlyPack } from "@/effects/defineCatalogueOnlyPack";

export const YUGIOH_EFFECT_PACK_ID = "yugioh";

const ASSET_BASE = "/assets/yugioh";
export const YUGIOH_FOIL_MASKS_URL = `${ASSET_BASE}/textures/masks`;

export const yugiohEffectPack = defineCatalogueOnlyPack({
  id: YUGIOH_EFFECT_PACK_ID,
  label: "Yu-Gi-Oh!",
  blurb: "Catalogue local Yu-Gi-Oh! — masques de foil par rareté",
  assetBase: ASSET_BASE,
  cardBackUrl: `${ASSET_BASE}/backs/en`,
  finishShader: { holo: "flare" },
});
