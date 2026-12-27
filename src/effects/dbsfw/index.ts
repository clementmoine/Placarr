/**
 * Fusion World effect pack — sleeve back, house foil on the shelf, and the
 * client shader in the Rendu tab (same FoilPlayroom grid as Lorcana / Pokémon).
 *
 * Lorcana model: catalogue aplat `art.client.webp` for shelf/grid (CSS `flare`
 * when a real mask exists); WebGL Frost stacks `layer.*` on detail / playroom.
 *
 * Le matériau WebGL est celui que le client livre pour la carte
 * (`cardMaterials.ts`) : mots-clés, flottants, couleurs et textures. Ce fichier
 * ne dit que deux choses que le bundle ne donne pas : quels calques le client
 * pose à l'exécution, et laquelle de ses deux versions montrer.
 *
 * Bandai does not publish a sleeve back; the verso is the Masters 7-ball image
 * (see curated/BACK.md).
 */
import {
  parseShaderDefaults,
  type FoilShaderDefaults,
} from "@/core/render/foil/shaderDefaults";
import { HOUSE_FOIL_SOURCE } from "@/core/render/foil/foilSource";
import { parseFoilScene } from "@/core/render/foil/scene";
import { defineCatalogueOnlyPack } from "@/effects/defineCatalogueOnlyPack";
import type {
  FoilMaterial,
  FoilTextureBinding,
} from "@/core/render/foil/types";
import type { PlayroomArt } from "@/effects/pokemon/playroomArt";
import {
  loadFoilScene,
  loadFusionWorldTextureFlags,
  loadShaderProps,
} from "@/lib/foilMetaLoad";
import { frostCardFragmentForKeywords } from "@/lib/unity/frostCardVariants";

import { dbsFwLayerSurfaces } from "@/providers/dragonball/dbsfw/masks";

import {
  cardMaterialFor,
  cardMaterialShader,
  dbsFwCatalogueFacePath,
  isLit,
  libraryMaterial,
  type CardMaterialRecord,
  type CardTextureRef,
} from "./cardMaterials";
import {
  DBS_FW_CLIENT_RENDERS,
  dbsFwFaceFileUrl,
  dbsFwPlayroomFaceUrl,
  type DbsFwClientRender,
} from "./clientRenders";
import { DBS_FW_S3TC_BY_WEBP } from "./s3tcSidecars.generated";

export const DBS_FW_EFFECT_PACK_ID = "dbs-fw";

/** Dossier du pack sous `data/`. */
const PACK_DATA_ID = "dragonball/fw";
const ASSET_BASE = `/assets/${PACK_DATA_ID}`;

const CLIENT_SOURCE = {
  name: "Fusion World Digital",
  url: "https://www.dbs-cardgame.com/fw/digital_member/?lang=en",
};

export const DBS_FW_FULL_FOIL_MASK_URL = `${ASSET_BASE}/full_foil_mask.webp`;

const FINISH_SHADER: Record<string, string> = {
  foil: "flare",
};

export const DBS_FW_FINISHES = Object.keys(FINISH_SHADER);

const rendersById = new Map(DBS_FW_CLIENT_RENDERS.map((row) => [row.id, row]));

function artsFor(name: string): PlayroomArt[] {
  const row = rendersById.get(name.trim().toLowerCase());
  return row
    ? [
        {
          imageUrl: dbsFwPlayroomFaceUrl(row.face),
          label: `${row.face.toUpperCase().replace("/", "-")} · ${row.label}`,
        },
      ]
    : [];
}

/** Texture partagée du kit, réglée comme dans le client. */
function plate(file: string): FoilTextureBinding {
  const flags = loadFusionWorldTextureFlags() as Record<
    string,
    (Partial<FoilTextureBinding> & { source?: string }) | undefined
  >;
  const { source: _source, ...settings } = flags[file] ?? {};
  const s3tc = DBS_FW_S3TC_BY_WEBP[file];
  return { file, ...settings, ...(s3tc ? { s3tc } : {}) };
}

/** Réglages communs à toutes les textures propres à une carte : sRGB, avec mips. */
const CARD_PLATE = { srgb: true, mipmaps: true, wrap: "clamp" } as const;

/**
 * Motif de l'hologramme de championnat : le shader l'impose à tous ses
 * matériaux (`m_NonModifiableTextures`), aucun ne le lie lui-même.
 */
const HOLOGRAM_SLOT =
  "_Texture2DAsset_32da5d2397d2431ead7d8e1ebfe3641b_Out_0_Texture2D";
const HOLOGRAM_FILE = "client-cardhologram.webp";

function cardMaterial(
  record: CardMaterialRecord,
  face: string,
): FoilMaterial | null {
  const shader = cardMaterialShader();
  const defaults = shader
    ? parseShaderDefaults(loadShaderProps(PACK_DATA_ID), shader)
    : null;
  if (!shader || !defaults) return null;

  const bind = (slot: string, ref: CardTextureRef): FoilTextureBinding => {
    // Liée dans le client mais pas extraite : le défaut du shader, qui éteint
    // le foil ou le holo, plutôt qu'une autre plaque.
    if (!ref) return {};
    const binding: FoilTextureBinding =
      "file" in ref
        ? plate(ref.file)
        : "card" in ref
          ? { file: dbsFwFaceFileUrl(face, ref.card), ...CARD_PLATE }
          : { role: ref.role, ...CARD_PLATE };
    return { ...binding, ...samplerOf(defaults, slot) };
  };

  const textures: FoilMaterial["textures"] = {};
  for (const [slot, ref] of Object.entries(record.textures)) {
    if (!/^_EffectsLayer\d/.test(slot)) textures[slot] = bind(slot, ref);
  }
  textures[HOLOGRAM_SLOT] = {
    ...plate(HOLOGRAM_FILE),
    ...samplerOf(defaults, HOLOGRAM_SLOT),
  };
  // Les calques de la face : le fichier rangé par l'extraction des faces dit
  // s'il existe, un calque absent reste transparent.
  textures._FrontTex = { role: "front", ...CARD_PLATE };
  textures._MiddleTex = { role: "middle", ...CARD_PLATE };
  textures._Frame2Tex = { role: "ink", ...CARD_PLATE };
  // Le cadre est un tableau ; le shader en lit les tranches 0 et 2.
  textures._FrameTex = {
    arrayLayers: [
      { role: "frame", ...CARD_PLATE },
      {},
      { role: "frameTop", ...CARD_PLATE },
    ],
  };
  Object.assign(textures, effectsArrays(record, defaults, bind));

  return {
    graph: shader,
    keywords: [...record.keywords],
    fragment: frostCardFragmentForKeywords(record.keywords),
    webgl: true,
    // Espace linéaire, attesté par les constantes du fragment : l'or du foil
    // (1 ; 0,6038 ; 0,0999) est la conversion exacte du sRGB (1 ; 0,8 ; 0,35).
    linearOutput: true,
    textures,
    floats: {
      ...record.floats,
      // Le matériau d'une carte de base ne lie ni cadre ni texte : le client
      // les pose à l'exécution. Le calque rangé fait foi, les deux portes
      // restent ouvertes.
      _UseFrame: 1,
      _UseFrame2: 1,
      // Global du pipeline, non attesté : 0 laisse la carte opaque.
      _AlphaToMaskAvailable: 0,
    },
    colors: { ...record.colors },
    // Scène de la visionneuse du client (`clientView.ts`, ADR-053).
    scene: parseFoilScene(loadFoilScene(PACK_DATA_ID)),
    shaderDefaults: defaults,
  };
}

function samplerOf(
  defaults: FoilShaderDefaults,
  slot: string,
): Partial<FoilTextureBinding> {
  return defaults.samplers?.[slot] ?? {};
}

/**
 * Les couches d'effets, en deux tableaux (motifs et mouvements) : le fragment
 * extrait les range ainsi pour tenir dans seize unités de texture.
 */
function effectsArrays(
  record: CardMaterialRecord,
  defaults: FoilShaderDefaults,
  bind: (slot: string, ref: CardTextureRef) => FoilTextureBinding,
): FoilMaterial["textures"] {
  const layers = [1, 2, 3, 4, 5, 6].filter(
    (n) => `_EffectsLayer${n}Tex` in record.textures,
  );
  const count = Math.max(0, ...layers);
  if (count === 0) return {};
  const slices = (kind: "Tex" | "Motion"): FoilTextureBinding[] =>
    Array.from({ length: count }, (_, index) => {
      const slot = `_EffectsLayer${index + 1}${kind}`;
      const motif = record.textures[`_EffectsLayer${index + 1}Tex`];
      // Une couche dont le motif manque ne dessine rien, mouvement compris.
      if (motif === null) return {};
      const ref = record.textures[slot];
      const { mipmaps: _mipmaps, ...binding } =
        ref === undefined ? { unity: slot } : bind(slot, ref);
      // Lues au niveau 0 par le shader ; un seul format par tableau.
      return { ...binding, srgb: true, ...samplerOf(defaults, slot) };
    });
  return {
    _EffectsLayersTex: { arrayLayers: slices("Tex") },
    _EffectsLayersMotion: { arrayLayers: slices("Motion") },
  };
}

function materialForRender(row: DbsFwClientRender): FoilMaterial | null {
  const record = row.library
    ? libraryMaterial(row.library)
    : cardMaterialFor(row.face, { effects: row.effects });
  return record ? cardMaterial(record, row.face) : null;
}

/**
 * Matériau d'un tirage foil. Le client livre parfois deux versions d'une carte,
 * l'une avec des couches d'effets ; laquelle il montre selon la vue n'est pas
 * attesté. Ici : la version sobre si elle porte déjà un foil ou un holo, sinon
 * celle à effets. Une carte sans l'un ni l'autre garde le rendu CSS.
 */
function materialForPrint(printKey: string | null | undefined) {
  const face = dbsFwCatalogueFacePath(printKey);
  if (!face) return null;
  const still = cardMaterialFor(face);
  const record = isLit(still)
    ? still
    : cardMaterialFor(face, { effects: true });
  return record && isLit(record) ? cardMaterial(record, face) : null;
}

export const dbsFwEffectPack = defineCatalogueOnlyPack({
  id: DBS_FW_EFFECT_PACK_ID,
  label: "Dragon Ball Super Card Game Fusion World",
  blurb: "Catalogue Bandai Fusion World — plaques du client dans Rendu",
  assetBase: ASSET_BASE,
  cardBackUrl: `${ASSET_BASE}/backs/en`,
  finishShader: FINISH_SHADER,
  fallbackFoilMaskUrl: DBS_FW_FULL_FOIL_MASK_URL,
  playroomArtForMaterial: (name) => artsFor(name)[0] ?? null,
  foilSource: (_name, { backend }) =>
    backend === "webgl" ? CLIENT_SOURCE : HOUSE_FOIL_SOURCE,
});

dbsFwEffectPack.listMaterials = () => DBS_FW_CLIENT_RENDERS.map(({ id }) => id);
dbsFwEffectPack.playroomArtsForMaterial = artsFor;
dbsFwEffectPack.material = (name) => {
  const row = rendersById.get(name.trim().toLowerCase());
  return row ? materialForRender(row) : null;
};
dbsFwEffectPack.layerSurfaces = dbsFwLayerSurfaces;
dbsFwEffectPack.resolveMaterialForPrint = (finish, _varnish, opts) =>
  (finish ?? "").trim().toLowerCase() === "foil"
    ? materialForPrint(opts?.printKey)
    : null;
