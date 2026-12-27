/**
 * Pack d'effets Magic: The Gathering — reflet maison, posé sur les masques que
 * le catalogue donne. Une carte sans masque reste à plat.
 */
import { defineCatalogueOnlyPack } from "@/effects/defineCatalogueOnlyPack";

export const MTG_EFFECT_PACK_ID = "mtg";

const ASSET_BASE = "/assets/mtg";

export const mtgEffectPack = defineCatalogueOnlyPack({
  id: MTG_EFFECT_PACK_ID,
  label: "Magic: The Gathering",
  blurb: "Catalogue Scryfall — dos classique, faces CDN, foil en look maison",
  assetBase: ASSET_BASE,
  cardBackUrl: `${ASSET_BASE}/backs/en`,
  finishShader: { foil: "flare" },
});
