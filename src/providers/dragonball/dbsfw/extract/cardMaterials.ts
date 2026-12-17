/**
 * Matériau Unity entier de chaque carte Fusion World, sans sélection de champs :
 * mots-clés, flottants, couleurs, textures liées (ADR-053). Beaucoup de cartes
 * partagent les mêmes valeurs : le fichier range chaque matériau une fois.
 */

import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

import {
  parseShaderDefaults,
  type FoilShaderDefaults,
} from "@/core/render/foil/shaderDefaults";
import type { FoilTextureRole } from "@/core/render/foil/types";
import {
  CARD_MATERIALS_VERSION,
  type CardMaterialEntry,
  type CardMaterialRecord,
  type CardMaterialsFile,
  type CardTextureRef,
} from "@/effects/dbsfw/cardMaterials";
import { writeJsonFile } from "@/lib/fs/jsonFile";
import { writeFileAtomic } from "@/lib/fs/writeFileAtomic";
import {
  openSharedBundles,
  readClientMaterials,
  type ClientMaterial,
  type ClientTextureRef,
} from "@/lib/unity/clientMaterials";
import { readShaderCubemaps } from "@/lib/unity/cubemap";
import { declaredCubes, finestCubeLevel } from "@/lib/unity/cubeLevels";
import { iterClassTrees, loadUnityFs } from "@/lib/unity/loadUnityFs";
import { SHADER_CLASS_ID } from "@/lib/unity/shader";
import {
  buildShaderPropsFile,
  readInlineSamplers,
} from "@/lib/unity/shaderProps";

import { fusionWorldCardBundle, fusionWorldMaskTexture } from "../masks";
import {
  clientFoilWebpName,
  sharedPlateFile,
  SHARED_PLATE_BUNDLES,
} from "./foilTextures";
import { cardFragmentSource } from "./shaders";

export const CARD_MATERIALS_FILE = "cardMaterials.json";
export const FW_SHADER_PROPS_FILE = "shaderProps.json";

/** Le shader qui dessine une carte. */
const CARD_SHADER = "Frost/Card";
const LIBRARY_BUNDLE = SHARED_PLATE_BUNDLES.materials;

/** Calques de la face, rangés à côté d'elle, par propriété du shader. */
const LAYER_ROLES: Record<string, FoilTextureRole> = {
  _FrontTex: "front",
  _MiddleTex: "middle",
  _FrameTex: "frame",
  _Frame2Tex: "ink",
  _CharaTex: "ink",
};
/** Textures que le shader impose à tous ses matériaux : rien à en dire. */
const SHADER_OWNED = /^_(?:Texture2D|Cubemap)Asset_/;

const single = (value: number) => Number(value.toPrecision(7));

function textureRef(
  slot: string,
  texture: ClientTextureRef | null,
  bundle: string,
): CardTextureRef {
  // Le cadre vient d'un bundle partagé ; l'extraction des faces le range aussi
  // par carte.
  const layer = LAYER_ROLES[slot];
  if (layer) return { role: layer };
  if (!texture) return null;
  if (texture.bundle !== bundle) {
    return { file: sharedPlateFile(texture.name, texture.bundle) };
  }
  const plate = fusionWorldMaskTexture(texture.name);
  return plate ? { card: plate.file } : null;
}

/** Ce que le matériau dit de plus que les défauts de son shader. */
export function cardMaterialRecord(
  material: ClientMaterial,
  bundle: string,
  defaults: FoilShaderDefaults,
): CardMaterialRecord {
  const floats: Record<string, number> = {};
  for (const [name, value] of Object.entries(material.floats)) {
    const known = defaults.floats[name];
    if (known !== undefined && known !== single(value)) {
      floats[name] = single(value);
    }
  }
  const colors: Record<string, number[]> = {};
  for (const [name, value] of Object.entries(material.colors)) {
    const known = defaults.colors[name];
    const read = value.map(single);
    if (known && known.some((v, i) => v !== read[i])) colors[name] = read;
  }
  const textures: Record<string, CardTextureRef> = {};
  for (const [slot, texture] of Object.entries(material.textures)) {
    if (SHADER_OWNED.test(slot)) continue;
    textures[slot] = textureRef(slot, texture, bundle);
  }
  return { keywords: material.keywords, floats, colors, textures };
}

const effectLayers = (material: ClientMaterial) =>
  Object.keys(material.textures).filter((slot) =>
    /^_EffectsLayer\dTex$/.test(slot),
  ).length;
const hasEffects = (material: ClientMaterial) =>
  !material.keywords.includes("EFFECTS_LAYER_COUNT_ZERO");
const isJapanese = (material: ClientMaterial) =>
  Object.values(material.textures).some((texture) =>
    /_ja$/i.test(texture?.name ?? ""),
  );

/**
 * Les matériaux d'une carte vue de face : ni sa vignette de terrain
 * (`CardField`), ni ses particules. Un jeu par langue : l'anglais prime, comme
 * pour les calques. `null` : le bundle ne livre pas de carte.
 */
export function pickCardMaterials(materials: readonly ClientMaterial[]): {
  still: ClientMaterial | null;
  effects: ClientMaterial | null;
} {
  const cards = materials.filter(
    (material) =>
      /^Card(?: |$)/.test(material.name) &&
      material.keywords.includes("ARTWORK_ON"),
  );
  const pick = (group: ClientMaterial[]) =>
    [...group].sort(
      (a, b) =>
        Number(isJapanese(a)) - Number(isJapanese(b)) ||
        Object.keys(b.textures).length - Object.keys(a.textures).length ||
        effectLayers(b) - effectLayers(a),
    )[0] ?? null;
  return {
    still: pick(cards.filter((material) => !hasEffects(material))),
    effects: pick(cards.filter(hasEffects)),
  };
}

export function buildCardMaterials(
  bundles: Iterable<{ file: string; materials: ClientMaterial[] }>,
  library: { file: string; materials: ClientMaterial[] },
  defaults: FoilShaderDefaults,
): CardMaterialsFile {
  const materials: CardMaterialRecord[] = [];
  const ranks = new Map<string, number>();
  const rankOf = (material: ClientMaterial, file: string): number => {
    const record = cardMaterialRecord(material, file, defaults);
    const key = JSON.stringify(record);
    const known = ranks.get(key);
    if (known !== undefined) return known;
    ranks.set(key, materials.length);
    return materials.push(record) - 1;
  };

  const cards: Record<string, CardMaterialEntry> = {};
  const partial = new Set<string>();
  for (const { file, materials: read } of bundles) {
    const card = fusionWorldCardBundle(file);
    // Un verso (bundle `…_back`) a son propre matériau, pas celui de la carte.
    if (!card || /_back(?:_|\.)/i.test(file)) continue;
    const key = `${card.set}/${card.folder}`;
    if (cards[key] && (card.partial || !partial.has(key))) continue;
    const { still, effects } = pickCardMaterials(read);
    const main = still ?? effects;
    if (!main) continue;
    cards[key] = {
      material: rankOf(main, file),
      ...(still && effects ? { effects: rankOf(effects, file) } : {}),
    };
    if (card.partial) partial.add(key);
    else partial.delete(key);
  }
  return {
    version: CARD_MATERIALS_VERSION,
    source: `packdata_assets_card_series_*.bundle et ${library.file}, objets Material ; une propriété absente vaut le défaut du shader`,
    shader: CARD_SHADER,
    materials,
    cards,
    library: Object.fromEntries(
      library.materials
        .filter((material) => material.name.startsWith("Card"))
        .map((material) => [
          material.name,
          rankOf(material, /* ses textures sont dans le kit */ ""),
        ]),
    ),
  };
}

/**
 * Niveau de mip le plus fin que les fragments extraits lisent dans ce cubemap :
 * les niveaux plus fins ne servent à personne.
 */
function finestLevelRead(shadersDir: string, sampler: string): number {
  const levels = (existsSync(shadersDir) ? readdirSync(shadersDir) : [])
    .filter((file) => file.endsWith(".frag"))
    .map((file) => readFileSync(path.join(shadersDir, file), "utf8"))
    .filter((source) => declaredCubes(source).includes(sampler))
    .map((source) => finestCubeLevel(source, sampler));
  return levels.length > 0 ? Math.min(...levels) : 0;
}

/**
 * Écrit `shaderProps.json` et `cardMaterials.json` depuis les bundles posés
 * sous staging. Un client illisible lève : rien n'est écrasé.
 */
export function extractFusionWorldCardMaterials(opts: {
  bundlesDir: string;
  foilDir: string;
}): { materials: number; cards: number; library: number } {
  const shaderBundle = SHARED_PLATE_BUNDLES.shader;
  const bytes = readFileSync(path.join(opts.bundlesDir, shaderBundle));
  const loaded = loadUnityFs(bytes);
  const props = buildShaderPropsFile(
    iterClassTrees(loaded, SHADER_CLASS_ID),
    shaderBundle,
    (name) => name === CARD_SHADER,
  );
  const entry = props.shaders[CARD_SHADER];
  const cubes = new Map<string, Uint8Array>();
  if (entry) {
    entry.samplers = readInlineSamplers(cardFragmentSource(bytes));
    const read = readShaderCubemaps(loaded, CARD_SHADER, (sampler) =>
      finestLevelRead(path.join(opts.foilDir, "shaders"), sampler),
    );
    for (const [sampler, cube] of read) {
      const file = clientFoilWebpName(cube.name).replace(/\.webp$/, ".cube");
      cubes.set(file, cube.payload);
      (entry.cubemaps ??= {})[sampler] = {
        file,
        srgb: cube.srgb,
        source: `${shaderBundle}, Shader ${CARD_SHADER}, m_NonModifiableTextures → Cubemap ${cube.name}`,
      };
    }
  }
  const defaults = parseShaderDefaults(props, CARD_SHADER);
  if (!defaults) {
    throw new Error(`${CARD_SHADER} illisible dans ${shaderBundle}`);
  }

  const shared = openSharedBundles(
    opts.bundlesDir,
    Object.values(SHARED_PLATE_BUNDLES),
  );
  const read = (file: string) => ({
    file,
    materials: readClientMaterials(opts.bundlesDir, file, shared),
  });
  const files = readdirSync(opts.bundlesDir)
    .filter((file) => fusionWorldCardBundle(file))
    .sort();
  const result = buildCardMaterials(
    (function* () {
      for (const file of files) yield read(file);
    })(),
    read(LIBRARY_BUNDLE),
    defaults,
  );
  const texturesDir = path.join(opts.foilDir, "textures");
  mkdirSync(texturesDir, { recursive: true });
  for (const [file, payload] of cubes) {
    writeFileSync(path.join(texturesDir, file), payload);
  }
  writeJsonFile(path.join(opts.foilDir, FW_SHADER_PROPS_FILE), props);
  // Sans indentation : le navigateur charge ce fichier en entier.
  writeFileAtomic(
    path.join(opts.foilDir, CARD_MATERIALS_FILE),
    `${JSON.stringify(result)}\n`,
  );
  return {
    materials: result.materials.length,
    cards: Object.keys(result.cards).length,
    library: Object.keys(result.library).length,
  };
}
