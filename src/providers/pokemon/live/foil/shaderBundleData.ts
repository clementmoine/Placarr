/**
 * Ce que le `shadersbundle` dit des shaders et des textures partagées, hors
 * images et fragments : réglages d'import (`textureFlags.json`) et défauts des
 * propriétés (`shaderProps.json`, ADR-053). Le bundle est purgé après le Sync :
 * ces fichiers sont tout ce qu'il en reste.
 */

import { readFileSync } from "node:fs";
import path from "node:path";

import { writeJsonFile } from "@/lib/fs/jsonFile";
import { resetFoilMetaCache } from "@/lib/foilMetaLoad";
import { iterClassTrees, loadUnityFs } from "@/lib/unity/loadUnityFs";
import { SHADER_CLASS_ID } from "@/lib/unity/shader";
import {
  buildShaderPropsFile,
  readTextureSettings,
  type TextureFlags,
} from "@/lib/unity/shaderProps";

const TEXTURE_CLASS_ID = 28;
/** Seuls shaders du bundle qui dessinent une carte. */
const CARD_SHADER = /^TPCi\/Cards3D\//;

export function readSharedTextureFlags(
  textures: Iterable<unknown>,
  file: string,
): Record<string, TextureFlags> {
  const out: Record<string, TextureFlags> = {};
  for (const item of textures) {
    const texture = item as { m_Name?: unknown; m_ColorSpace?: unknown };
    const name = typeof texture.m_Name === "string" ? texture.m_Name : "";
    if (!name) continue;
    out[name] = {
      srgb: Number(texture.m_ColorSpace ?? 0) === 1,
      ...readTextureSettings(texture),
      source: `${file}, Texture2D ${name}`,
    };
  }
  return out;
}

export const TEXTURE_FLAGS_FILE = "textureFlags.json";
export const SHADER_PROPS_FILE = "shaderProps.json";

/** Écrit les deux fichiers depuis le bundle. */
export function writeShaderBundleData(
  shadersBundlePath: string,
  packDir: string,
): { textures: number; shaders: number } {
  const file = path.basename(shadersBundlePath);
  const loaded = loadUnityFs(readFileSync(shadersBundlePath));
  const flags = readSharedTextureFlags(
    iterClassTrees(loaded, TEXTURE_CLASS_ID),
    file,
  );
  const props = buildShaderPropsFile(
    iterClassTrees(loaded, SHADER_CLASS_ID),
    file,
    (name) => CARD_SHADER.test(name),
  );
  const counts = {
    textures: Object.keys(flags).length,
    shaders: Object.keys(props.shaders).length,
  };
  // Un bundle illisible n'efface pas ce qu'un bundle précédent avait donné.
  if (counts.textures > 0) {
    writeJsonFile(path.join(packDir, TEXTURE_FLAGS_FILE), flags);
  }
  if (counts.shaders > 0) {
    writeJsonFile(path.join(packDir, SHADER_PROPS_FILE), props);
  }
  resetFoilMetaCache();
  return counts;
}
