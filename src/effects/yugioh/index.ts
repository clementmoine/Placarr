/**
 * Pack d'effets Yu-Gi-Oh!. Sur les cartes, le reflet est celui de la maison ;
 * la Sync pose sur chacune le masque de sa rareté. Pas de masque de secours :
 * sans zone attestée, une carte reste mate.
 *
 * La galerie montre en plus les finitions de Master Duel, telles que la Sync
 * les reprend du paquet du jeu. Aucune rareté imprimée ne leur est reliée : rien
 * ne l'atteste, donc `resolveMaterialForPrint` n'en rend jamais.
 */
import { HOUSE_FOIL_SOURCE } from "@/core/render/foil/foilSource";
import { parseFoilScene } from "@/core/render/foil/scene";
import { parseShaderDefaults } from "@/core/render/foil/shaderDefaults";
import type { FoilMaterial } from "@/core/render/foil/types";
import { defineCatalogueOnlyPack } from "@/effects/defineCatalogueOnlyPack";
import {
  loadFoilManifest,
  loadFoilScene,
  loadPlayroomSamples,
  loadShaderProps,
  registerFoilMetaFiles,
} from "@/lib/foilMetaLoad";

export const YUGIOH_EFFECT_PACK_ID = "yugioh";

/** Dossier du pack sous `data/` : le même mot que le pack d'effets. */
const PACK_DATA_ID = YUGIOH_EFFECT_PACK_ID;
const ASSET_BASE = `/assets/${PACK_DATA_ID}`;
export const YUGIOH_FOIL_MASKS_URL = `${ASSET_BASE}/textures/masks`;

const CLIENT_SOURCE = {
  name: "Yu-Gi-Oh! Master Duel",
  url: "https://www.konami.com/yugioh/masterduel/",
};

function clientMaterials(): Record<string, FoilMaterial> {
  const { materials } = loadFoilManifest(PACK_DATA_ID);
  return (materials ?? {}) as Record<string, FoilMaterial>;
}

/** Même objet pour le même relevé : une identité neuve remonte le WebGL. */
const RESOLVED = new WeakMap<FoilMaterial, FoilMaterial>();

function clientMaterial(name: string): FoilMaterial | null {
  const sheet = clientMaterials()[name];
  if (!sheet) return null;
  const known = RESOLVED.get(sheet);
  if (known) return known;
  const scene = parseFoilScene(loadFoilScene(PACK_DATA_ID));
  const shaderDefaults = parseShaderDefaults(
    loadShaderProps(PACK_DATA_ID),
    sheet.graph,
  );
  // Sans eux le rendu serait faux : le matériau attend que tout soit chargé.
  if (!scene || !shaderDefaults) return null;
  // Espace Gamma (`PlayerSettings`) : textures et sortie restent brutes.
  const material = { ...sheet, webgl: true, scene, shaderDefaults };
  RESOLVED.set(sheet, material);
  return material;
}

registerFoilMetaFiles(PACK_DATA_ID, [
  "manifest.json",
  "samples.json",
  "scene.json",
  "shaderProps.json",
]);

export const yugiohEffectPack = defineCatalogueOnlyPack({
  id: YUGIOH_EFFECT_PACK_ID,
  label: "Yu-Gi-Oh!",
  blurb: "Masques de foil par rareté — finitions de Master Duel dans Rendu",
  assetBase: ASSET_BASE,
  cardBackUrl: `${ASSET_BASE}/backs/en`,
  finishShader: { holo: "flare" },
  foilSource: (_name, { backend }) =>
    backend === "webgl" ? CLIENT_SOURCE : HOUSE_FOIL_SOURCE,
});

yugiohEffectPack.listMaterials = () => Object.keys(clientMaterials()).sort();
yugiohEffectPack.material = clientMaterial;
yugiohEffectPack.playroomArtsForMaterial = (name) =>
  clientMaterials()[name] ? loadPlayroomSamples(PACK_DATA_ID) : [];
