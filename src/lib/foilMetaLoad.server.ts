/**
 * Server/scripts filesystem backend for {@link foilMetaLoad}.
 * Import this module once on any Node entry (API, worker, provider, CLI).
 *
 * No `server-only` — workers/scripts use tsx outside Next's RSC resolver
 * (same rationale as `cardFoilIndex`).
 */

import fs from "node:fs";
import path from "node:path";

import {
  installPokemonShaderStemScanner,
  invalidatePokemonFoilNamesCache,
} from "@/effects/pokemon/foilNames";
import {
  installFoilMetaFileReader,
  installFoilMetaFileWriter,
} from "@/lib/foilMetaLoad";
import { writeFileAtomic } from "@/lib/fs/writeFileAtomic";
import { packShadersDir } from "@/lib/packPaths";
import { dataRoot } from "@/lib/runtimeData";
import { exportLorcanaCardsIndexJson } from "@/providers/lorcana/lorcanatcg/indexStore";
import { readJsonFile } from "@/lib/fs/jsonFile";

function absPath(relativeUnderData: string): string {
  return path.join(dataRoot(), ...relativeUnderData.split("/").filter(Boolean));
}

installFoilMetaFileReader((relativeUnderData, fallback) => {
  if (relativeUnderData === "lorcana/cards-index.json") {
    const fromDb = exportLorcanaCardsIndexJson();
    return (fromDb ?? fallback) as typeof fallback;
  }
  const filePath = absPath(relativeUnderData);
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return readJsonFile<typeof fallback>(filePath);
  } catch {
    return fallback;
  }
});

installFoilMetaFileWriter((relativeUnderData, value) => {
  const filePath = absPath(relativeUnderData);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  // Atomic: a concurrent reader never sees a half-written JSON.
  writeFileAtomic(filePath, `${JSON.stringify(value, null, 2)}\n`);
});

installPokemonShaderStemScanner(() => {
  const dir = packShadersDir("pokemon");
  if (!fs.existsSync(dir)) return [];
  try {
    return fs
      .readdirSync(dir)
      .filter((n) => n.endsWith(".frag"))
      .map((n) => n.replace(/\.frag$/i, ""));
  } catch {
    return [];
  }
});

invalidatePokemonFoilNamesCache();

export {
  FOIL_META_KEYS,
  hydrateFoilMetaFromAssets,
  loadCardsIndexJson,
  loadFoilManifest,
  loadFragStems,
  loadLiveFoilMasks,
  loadMaterialSheets,
  loadReprintMeta,
  loadSharedMotifs,
  loadTextureFlags,
  readDataJsonSync,
  resetFoilMetaCache,
  writeDataJsonSync,
} from "@/lib/foilMetaLoad";
