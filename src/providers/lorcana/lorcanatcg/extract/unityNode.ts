/**
 * Full Node Lorcana Unity extract (ADR-021) — replaces legacy UnityPy
 * ``mobile.py`` / ``dump_unity.py``.
 */

import { mkdirSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";

import type { AssetManager } from "unityfs-js";

import { writeFileAtomic } from "@/lib/fs/writeFileAtomic";

import {
  extractLorcanaShaders,
  LORCANA_SHADER_FRAG_COUNT,
} from "@/providers/lorcana/lorcanatcg/extract/shaders";
import {
  applyAstcToManifest,
  buildLorcanaManifest,
} from "@/providers/lorcana/lorcanatcg/extract/materials";
import { syncLorcanaScene } from "@/providers/lorcana/lorcanatcg/extract/scene";
import {
  dumpLorcanaCardBack,
  dumpLorcanaTextures,
  loadLorcanaUnityBundle,
} from "@/providers/lorcana/lorcanatcg/extract/textures";
import {
  lorcanaApksDir,
  primaryUnityBundlePath,
  resolveLorcanaUnityDataDir,
} from "@/providers/lorcana/lorcanatcg/extract/unityApk";
import { foilPackDir, packCardsDir } from "@/providers/shared/foilPaths";
import { createLog } from "@/lib/log";
import { writeJsonFile } from "@/lib/fs/jsonFile";
import {
  buildShaderPropsFile,
  readTextureSettings,
  type UnityTextureSettings,
} from "@/lib/unity/shaderProps";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

const PLAY_HINT =
  "https://play.google.com/store/apps/details?id=com.ravensburger.disney.lorcana";

export type ExtractUnityNodeOpts = {
  repo: string;
  apk?: string | null;
  data?: string | null;
};

export type ExtractUnityNodeResult = {
  provider: "lorcanamobile";
  pack: string;
  shaders: number;
  textures: number;
  astcFiles: number;
  manifest: string;
  foil: string;
  playStore: string;
  nodeExtract: true;
  cardBack: boolean;
};

function clearStaleTextures(texturesDir: string): void {
  if (!texturesDir) return;
  try {
    for (const stale of readdirSync(texturesDir)) {
      if (/\.(png|astc|jpg|jpeg|webp)$/i.test(stale)) {
        rmSync(path.join(texturesDir, stale));
      }
    }
  } catch {
    /* ignore */
  }
}

function indexObjects(
  am: AssetManager,
  shadersByPath: Map<string, string>,
): {
  texturesByPath: Map<string, string>;
  textureSettingsByName: Map<string, UnityTextureSettings>;
  shadersByPath: Map<string, string>;
  materials: Array<{ object?: unknown }>;
} {
  const texturesByPath = new Map<string, string>();
  const textureSettingsByName = new Map<string, UnityTextureSettings>();
  const materials: Array<{ object?: unknown }> = [];

  for (const info of am.getObjectInfosByClass("Texture2D")) {
    try {
      const tex = info.object as { name?: string };
      const name = String(tex.name ?? info.name ?? "");
      if (!name) continue;
      texturesByPath.set(String(info.pathID), name);
      const settings = readTextureSettings(tex);
      if (settings) textureSettingsByName.set(name, settings);
    } catch {
      /* skip */
    }
  }

  for (const info of am.getObjectInfosByClass("Material")) {
    try {
      materials.push({ object: info.object });
    } catch {
      /* skip */
    }
  }

  return {
    texturesByPath,
    textureSettingsByName,
    shadersByPath,
    materials,
  };
}

export async function extractUnityNode(
  opts: ExtractUnityNodeOpts,
): Promise<ExtractUnityNodeResult> {
  const dataDir = resolveLorcanaUnityDataDir(opts);
  const bundlePath = primaryUnityBundlePath(dataDir);
  rawLog.info(`Bundle: ${bundlePath}`);

  const pack = "lorcana";
  const foilDir = foilPackDir(opts.repo, pack);
  const shadersDir = path.join(foilDir, "shaders");
  const texturesDir = path.join(foilDir, "textures");
  const manifestPath = path.join(foilDir, "manifest.json");
  const cardBackPath = path.join(packCardsDir(opts.repo, pack), "back.webp");
  mkdirSync(shadersDir, { recursive: true });

  const unity = await loadLorcanaUnityBundle(bundlePath);

  rawLog.info("Phase 1 — shaders (Tilt + Time)");
  const { maps, files, shadersByPath } = await extractLorcanaShaders({
    dataDir,
    shadersDir,
    am: unity.am,
  });
  rawLog.info(`  Node: ${files.size}/${LORCANA_SHADER_FRAG_COUNT} frags`);
  if (!Object.keys(maps.tilt).length && !Object.keys(maps.time).length) {
    throw new Error(
      "No card-effect shaders found — merge base.apk + UnityDataAssetPack.apk",
    );
  }

  const props = buildShaderPropsFile(
    unity.am.getObjectInfosByClass("Shader").map((info) => info.object),
    path.basename(bundlePath),
    (name) => name in maps.tilt,
  );
  writeJsonFile(path.join(foilDir, "shaderProps.json"), props);

  const { motion } = syncLorcanaScene({
    apksDir: lorcanaApksDir(opts.repo),
    foilDir,
  });
  if (!motion?.tiltPhase.value || !motion.deviceRotation.value) {
    rawLog.warn("  ⚠ motion law not read — tilt keeps the time scroll");
  }

  rawLog.info("Phase 2 — materials");
  const indexed = indexObjects(unity.am, shadersByPath);
  const { manifest, bundleTextures } = buildLorcanaManifest(
    indexed.materials.map((m) => m.object) as never[],
    indexed.texturesByPath,
    indexed.textureSettingsByName,
    indexed.shadersByPath,
    maps,
    shadersDir,
  );
  writeFileAtomic(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

  rawLog.info("Phase 3 — textures");
  clearStaleTextures(texturesDir);
  const { astcByName, astcFiles } = await dumpLorcanaTextures(
    unity,
    bundleTextures,
    texturesDir,
  );
  const patched = applyAstcToManifest(manifest, astcByName);
  if (patched > 0) {
    writeFileAtomic(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  }

  rawLog.info("Phase 4 — card back");
  const cardBack = await dumpLorcanaCardBack(unity, cardBackPath);

  return {
    provider: "lorcanamobile",
    pack,
    shaders: Object.keys(maps.tilt).length + Object.keys(maps.time).length,
    textures: bundleTextures.size,
    astcFiles,
    manifest: manifestPath,
    foil: foilDir,
    playStore: PLAY_HINT,
    nodeExtract: true,
    cardBack,
  };
}
