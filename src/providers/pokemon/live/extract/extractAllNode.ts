/**
 * Full Node Unity extract for TCG Live (ADR-021) — replaces legacy UnityPy
 * ``extract.py``.
 */

import { existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { timeGlobals, type FoilSceneFile } from "@/core/render/foil/scene";
import {
  foilPackDir,
  packDataDir,
  packStagingDir,
} from "@/providers/shared/foilPaths";
import {
  buildKeyedCards,
  writeFoilManifestDump,
  writeRuntimeCards,
} from "@/providers/pokemon/live/extract/buildRuntimeCards";
import { dumpPokemonCardApk } from "@/providers/pokemon/live/extract/dumpCardApk";
import { extractCardsNode } from "@/providers/pokemon/live/extract/extractCardsNode";
import { writeCardLaminates } from "@/providers/pokemon/live/extract/cardLaminates";
import { loadBundleLedger } from "@/providers/pokemon/live/extract/bundleLedger";
import {
  syncFoilSceneFile,
  writeSceneSpeedFactors,
} from "@/providers/pokemon/live/extract/foilScene";
import {
  ensureCssStencilAlpha,
  extractShadersBundle,
} from "@/providers/pokemon/live/foil/extractShadersBundle";
import {
  clientVersionOf,
  keepShaderKit,
  kitFromBundle,
  serveConstantSpeedShaders,
} from "@/providers/pokemon/live/foil/shaderVersions";
import { writeMaterialSheets } from "@/providers/pokemon/live/foil/writeMaterialSheets";
import { writeShaderBundleData } from "@/providers/pokemon/live/foil/shaderBundleData";
import { pokemonShadersDumpFresh } from "@/providers/pokemon/live/foil/shadersDumpFresh";
import type { TextureMode } from "@/providers/pokemon/live/extract/extractCardTextures";
import { writeJsonFile } from "@/lib/fs/jsonFile";
import { createLog } from "@/lib/log";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

export type ExtractAllNodeOpts = {
  repo: string;
  bundlesDir: string;
  textureMode?: TextureMode;
  limitCards?: number;
  extractWorkers?: number;
};

export type ExtractAllNodeReport = {
  shaders: Record<string, unknown>;
  cardBundlesProcessed: number;
  cardBundlesSkipped: number;
  manifestRows: number;
  keyedBundles: number;
  extractErrors: number;
  textureMode: string;
  workers: number;
  packDir: string;
  runtimeCards: string | null;
  cardQuad: unknown;
  cardBackOk: boolean;
  nodeExtract: true;
};

/**
 * Garde les fragments de la version courante, puis sert ceux qui défilent à
 * vitesse constante. Après la scène : elle dit quels globaux sont des temps.
 */
export async function serveShaders(
  repo: string,
  packDir: string,
  shadersBundle: string,
  scene: FoilSceneFile,
): Promise<void> {
  const version = clientVersionOf(
    loadBundleLedger(packDataDir(repo, "pokemon")).contentBase,
  );
  if (!version) {
    rawLog.warn("  version du client inconnue — fragments servis tels quels");
    return;
  }
  if (pathExists(shadersBundle)) {
    keepShaderKit(packDir, version, kitFromBundle(readFileSync(shadersBundle)));
  }
  const served = await serveConstantSpeedShaders({
    packDir,
    version,
    times: timeGlobals(scene).map(({ name, law }) => ({
      name,
      law,
      source: scene.globals[name]?.source ?? name,
    })),
  });
  if (!served) return;
  writeSceneSpeedFactors(packDir, scene, served.speedFactors);
  const earlier = Object.entries(served.earlier);
  if (earlier.length > 0) {
    rawLog.info(
      `  vitesse constante → ${earlier.map(([name, from]) => `${name} (${from})`).join(", ")}`,
    );
  }
  if (served.steadied.length > 0) {
    rawLog.info(
      `  sans version saine, temps de trop fixé à ${served.seconds} s → ${served.steadied.join(", ")}`,
    );
  }
  if (served.unresolved.length > 0) {
    rawLog.warn(
      `  accélèrent dans toutes les versions connues → ${served.unresolved.join(", ")}`,
    );
  }
}

export async function extractAllNode(
  opts: ExtractAllNodeOpts,
): Promise<ExtractAllNodeReport> {
  const textureMode = opts.textureMode ?? "cards";
  const packDir = foilPackDir(opts.repo, "pokemon");
  mkdirSync(packDir, { recursive: true });

  const { installFullFoilMask } =
    await import("@/providers/shared/cardCatalogue/curatedAssets");
  const mask = await installFullFoilMask("pokemon");
  if (mask.installed) {
    rawLog.info(`  full foil mask → ${mask.dest}`);
  }

  let cardQuad: unknown = null;
  let cardBackOk = false;
  rawLog.info("── extract card UV rect + back (Node, ADR-021 D)");
  const apkResult = await dumpPokemonCardApk({ repo: opts.repo });
  rawLog.info(
    `  cardQuad ok=${Boolean(apkResult.ok)} back=${Boolean(apkResult.cardBackOk)} → ${apkResult.uvRectPath ?? "?"}`,
  );
  cardQuad = apkResult.cardQuad;
  cardBackOk = Boolean(apkResult.cardBackOk);

  const shadersBundle = path.join(opts.bundlesDir, "shadersbundle");
  let shaderReport: Record<string, unknown> = {};
  if (pathExists(shadersBundle)) {
    if (pokemonShadersDumpFresh(packDir, shadersBundle)) {
      rawLog.info(
        "── shaders + material sheets already newer than shadersbundle — skip",
      );
      shaderReport = { skipped: true, reason: "artifacts-fresh" };
    } else {
      rawLog.info("── extract shaders + shared textures (Node, ADR-021 C)");
      const shaderResult = await extractShadersBundle({
        shadersBundlePath: shadersBundle,
        packDir,
      });
      shaderReport = {
        shadersWritten: shaderResult.shadersWritten,
        foilNames: shaderResult.foilNames,
        sharedTextures: shaderResult.sharedTextures,
      };
      rawLog.info(
        `  shaders done — frags=${shaderResult.shadersWritten.length} sharedTex=${shaderResult.sharedTextures}`,
      );

      rawLog.info("── material sheets (Node)");
      const sheets = writeMaterialSheets(opts.repo, shadersBundle);
      rawLog.info(
        `  material sheets → ${sheets.materialSheetsPath} + ${path.basename(sheets.sharedMotifsPath)}`,
      );

      const data = writeShaderBundleData(shadersBundle, packDir);
      rawLog.info(
        `  réglages de texture=${data.textures} défauts de shader=${data.shaders}`,
      );
    }
  }

  // Après les fragments : leurs uniformes disent quoi chercher dans le client.
  const scene = await syncFoilSceneFile({
    foilDir: packDir,
    stagingDir: packStagingDir(opts.repo, "pokemon"),
    quad: apkResult.cardQuad,
  });
  rawLog.info(
    `── foil scene → block=${Object.keys(scene.propertyBlock).length} globals=${Object.keys(scene.globals).length} pose=${scene.pose.rest.value ? "lue" : "non lue"} caméra=${scene.camera.distance.value ? "lue" : "non lue"}`,
  );

  await serveShaders(opts.repo, packDir, shadersBundle, scene);

  const carved = await ensureCssStencilAlpha(path.join(packDir, "textures"));
  if (carved.length > 0) {
    rawLog.info(`  stencils CSS → alpha : ${carved.join(", ")}`);
  }

  rawLog.info(`── extract card textures (Node, ADR-021 B) mode=${textureMode}`);
  const cardsResult = await extractCardsNode({
    repo: opts.repo,
    bundlesDir: opts.bundlesDir,
    textureMode,
    limitCards: opts.limitCards,
  });
  rawLog.info(
    `  cards done — bundles=${cardsResult.bundles} written=${cardsResult.written} skipped=${cardsResult.skipped} errors=${cardsResult.errors}`,
  );

  const laminates = writeCardLaminates(packDir, cardsResult.rows);
  rawLog.info(`  laminés par carte → ${laminates}`);

  const foilManifestPath = writeFoilManifestDump(opts.repo, cardsResult.rows);
  const runtimeCards = writeRuntimeCards(opts.repo, cardsResult.rows);
  rawLog.info(
    `  runtime cards → ${runtimeCards} (${Object.keys(buildKeyedCards(cardsResult.rows)).length} bundles)`,
  );

  const workers = Math.max(1, opts.extractWorkers ?? 1);
  const meta: ExtractAllNodeReport = {
    shaders: shaderReport,
    cardBundlesProcessed: cardsResult.bundles,
    cardBundlesSkipped: cardsResult.skipped,
    manifestRows: cardsResult.rows.length,
    keyedBundles: Object.keys(buildKeyedCards(cardsResult.rows)).length,
    extractErrors: cardsResult.errors,
    textureMode,
    workers,
    packDir,
    runtimeCards,
    cardQuad,
    cardBackOk,
    nodeExtract: true,
  };

  writeJsonFile(path.join(packDir, "extract-report.json"), {
    ...meta,
    foilManifestPath,
  });

  return meta;
}

function pathExists(p: string): boolean {
  return existsSync(p);
}
