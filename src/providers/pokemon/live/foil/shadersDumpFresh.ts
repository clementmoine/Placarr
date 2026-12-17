/**
 * Skip re-extract of shadersbundle when foil outputs are already newer.
 */

import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

import { SHADER_PROPS_FILE, TEXTURE_FLAGS_FILE } from "./shaderBundleData";

function listFiles(dir: string, ext: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.toLowerCase().endsWith(ext))
    .map((name) => path.join(dir, name));
}

/** Shaders + shared textures + material sheets not older than `shadersbundle`. */
export function pokemonShadersDumpFresh(
  packDir: string,
  shadersBundlePath: string,
): boolean {
  if (!existsSync(shadersBundlePath)) return false;
  const sheets = path.join(packDir, "materialSheets.json");
  const motifs = path.join(packDir, "shared-motifs.json");
  const flags = path.join(packDir, TEXTURE_FLAGS_FILE);
  const props = path.join(packDir, SHADER_PROPS_FILE);
  const frags = listFiles(path.join(packDir, "shaders"), ".frag");
  const textures = listFiles(path.join(packDir, "textures"), ".webp");
  if (![sheets, motifs, flags, props].every((file) => existsSync(file))) {
    return false;
  }
  if (!frags.length || !textures.length) return false;
  const bundleMtime = statSync(shadersBundlePath).mtimeMs;
  const oldest = Math.min(
    statSync(sheets).mtimeMs,
    statSync(motifs).mtimeMs,
    statSync(flags).mtimeMs,
    statSync(props).mtimeMs,
    ...frags.map((file) => statSync(file).mtimeMs),
    ...textures.map((file) => statSync(file).mtimeMs),
  );
  return oldest >= bundleMtime;
}
