/**
 * Pack d'effets One Piece Card Game — catalogue only, pas de dump foil.
 * Le reflet maison ne se pose que sur les masques que le catalogue donne : une
 * carte brillante sans masque reste à plat.
 */
import { defineCatalogueOnlyPack } from "@/effects/defineCatalogueOnlyPack";

export const ONEPIECE_EFFECT_PACK_ID = "onepiece";

const ASSET_BASE = "/assets/onepiece";

export const onepieceEffectPack = defineCatalogueOnlyPack({
  id: ONEPIECE_EFFECT_PACK_ID,
  label: "One Piece Card Game",
  blurb: "Catalogue local OPTCG — reflet maison sur les DON!! brillantes",
  assetBase: ASSET_BASE,
  cardBackUrl: `${ASSET_BASE}/backs/en`,
  finishShader: { holo: "flare" },
});
