/**
 * Client foil kit extract — shaders + shared plates + per-card masks/faces.
 *
 * Source of truth: Xsolla CDN via GUS → `data/dragonball/fw/staging/xsolla/`,
 * posé par l'étape commune `ensurePackClient` avant la Sync / l'Extract
 * (ADR-026) — cette étape ne télécharge rien, elle lit le client posé.
 *
 * Freshness:
 * - CDN volumes: reuse when `version.json` matches GUS version/build (no redownload).
 * - Kit steps: skip when stamp.kit.*Ok for that same version (no force / limit / match)
 *   and the files the step wrote are still on disk (count kept in stamp.kit.outputs).
 * - Per-card faces/masks still skip individually when walking is required.
 * - New CDN version clears kit flags and re-runs extract steps.
 */
import { join } from "node:path";

import { foilPackDir, packCardsDir } from "@/lib/packPaths";
import {
  foilKitStepFresh,
  readStagedFusionWorldClient,
  updateFwClientKit,
  type FwClientStamp,
  type FwFoilKitStamp,
  type FwFoilKitStep,
} from "@/providers/dragonball/dbsfw/cdn/ensureClient";
import { fwKitOutputCount } from "@/providers/dragonball/dbsfw/extract/kitOutputs";
import { CLIENT_FACE_BAKE_ID } from "@/providers/dragonball/dbsfw/clientFacePolicy";
import { DBS_FW_PACK_ID } from "@/providers/dragonball/dbsfw/indexStore";
import { existsSync } from "node:fs";
import { createLog } from "@/lib/log";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

/** À changer quand les fragments, les textures ou les matériaux s'écrivent autrement. */
const FOIL_KIT_ID = "client-scene-v3";

export type RunDbsFwFoilExtractOpts = {
  force?: boolean;
  limit?: number;
  match?: string;
  /** Override Addressables root (tests / already-staged tree). */
  bundlesDir?: string;
  /** Racine staging Xsolla (tests). */
  stagingRoot?: string;
  repo?: string;
};

export type RunDbsFwFoilExtractResult = {
  skipped: boolean;
  reason?: string;
  source?: "cdn" | "override";
  cdnReused?: boolean;
  kitVersion?: string;
  shaders?: { written: string[]; frostVariants: number; uiHologram: boolean };
  textures?: {
    webpWritten: number;
    s3tcWritten: number;
    missing: string[];
    skippedBc7: number;
  };
  materials?: { materials: number; cards: number; library: number };
  masks?: { written: number; skipped: number; failed: number };
  faces?: { written: number; skipped: number; failed: number };
  kitSkipped?: {
    shaders?: boolean;
    textures?: boolean;
    materials?: boolean;
    masks?: boolean;
    faces?: boolean;
  };
};

function resolveBundlesDir(opts: RunDbsFwFoilExtractOpts): {
  dir: string;
  source: "cdn" | "override";
  stamp?: FwClientStamp;
} | null {
  if (opts.bundlesDir) {
    return existsSync(opts.bundlesDir)
      ? { dir: opts.bundlesDir, source: "override" }
      : null;
  }
  const staged = readStagedFusionWorldClient(opts.stagingRoot);
  return staged
    ? { dir: staged.bundlesDir, source: "cdn", stamp: staged.stamp }
    : null;
}

function markKit(
  stamp: FwClientStamp | undefined,
  patch: Omit<FwFoilKitStamp, "updatedAt">,
  source: "cdn" | "override",
): void {
  if (source !== "cdn" || !stamp) return;
  updateFwClientKit(patch);
}

/**
 * Dump the Fusion World foil kit into `data/dragonball/fw/foil/` (+ card layers).
 */
export async function runDbsFwFoilExtract(
  opts: RunDbsFwFoilExtractOpts = {},
): Promise<RunDbsFwFoilExtractResult> {
  const resolved = resolveBundlesDir(opts);
  if (!resolved) {
    rawLog.info(
      "skip foil: pas de client posé (l'étape client de la Sync le télécharge — GUS/Xsolla, 7-Zip)",
    );
    return { skipped: true, reason: "no-cdn-client" };
  }

  const { dir: bundlesDir, source, stamp } = resolved;
  // Le tampon d'une nouvelle version n'a pas encore de `kit` : rien n'a été
  // extrait de ce client → tout refaire, même des faces qui semblent à jour.
  const cdnReused = Boolean(stamp?.kit);
  const force =
    opts.force === true || (source === "cdn" && cdnReused === false);
  const partial = opts.limit != null || Boolean(opts.match);

  rawLog.info(
    `── fw foil : bundles ← ${source} (${bundlesDir})` +
      (stamp
        ? cdnReused
          ? ` [cdn reuse v${stamp?.version}]`
          : ` [cdn fresh v${stamp?.version}]`
        : ""),
  );

  const [
    { extractFusionWorldShaders },
    { extractFusionWorldFoilTextures },
    { extractFusionWorldCardMaterials },
    { syncFusionWorldScene },
    { extractFusionWorldCardMasks },
    { extractFusionWorldCardFaces },
  ] = await Promise.all([
    import("@/providers/dragonball/dbsfw/extract/shaders"),
    import("@/providers/dragonball/dbsfw/extract/foilTextures"),
    import("@/providers/dragonball/dbsfw/extract/cardMaterials"),
    import("@/providers/dragonball/dbsfw/extract/scene"),
    import("@/providers/dragonball/dbsfw/extract/cardMasks"),
    import("@/providers/dragonball/dbsfw/extract/cardFaces"),
  ]);

  const repo = opts.repo ?? process.cwd();
  const packFoil = foilPackDir(DBS_FW_PACK_ID);
  const texturesDir = join(packFoil, "textures");
  const shadersDir = join(packFoil, "shaders");
  const sidecarModulePath = join(
    repo,
    "src/effects/dbsfw/s3tcSidecars.generated.ts",
  );

  const kitSkipped: RunDbsFwFoilExtractResult["kitSkipped"] = {};
  const kitOpts = {
    kitRecipe: FOIL_KIT_ID,
    force,
    limit: opts.limit,
    match: opts.match,
  };
  const outputDirs = {
    foilDir: packFoil,
    cardsDir: packCardsDir(DBS_FW_PACK_ID),
  };
  /** Étape à sauter : tampon à jour et fichiers encore sur disque. */
  const stepFresh = (
    step: FwFoilKitStep,
    extra: { facesRecipe?: string } = {},
  ): boolean => {
    const stampOpts = { ...kitOpts, ...extra };
    if (!foilKitStepFresh(stamp, step, stampOpts)) return false;
    const onDisk = fwKitOutputCount(step, outputDirs);
    if (
      foilKitStepFresh(stamp, step, { ...stampOpts, outputsOnDisk: onDisk })
    ) {
      return true;
    }
    const recorded = stamp?.kit?.outputs?.[step];
    rawLog.info(
      `── fw foil : ${step} — fichiers manquants sur disque (${onDisk}${recorded != null ? `/${recorded}` : ""}), étape rejouée`,
    );
    return false;
  };
  const outputsOf = (step: FwFoilKitStep) => ({
    outputs: { [step]: fwKitOutputCount(step, outputDirs) },
  });

  let shaders: RunDbsFwFoilExtractResult["shaders"];
  if (stepFresh("shadersOk")) {
    kitSkipped.shaders = true;
    rawLog.info("── fw foil : shaders — skip (kit stamp ok for this version)");
  } else {
    rawLog.info("── fw foil : shaders (FrostCard COUNT variants + UIHologram)");
    shaders = await extractFusionWorldShaders({
      shadersDir,
      bundlesDir,
      force,
    });
    rawLog.info(
      `   shaders : ${shaders.written.length} written / ${shaders.frostVariants} Frost variants` +
        (shaders.uiHologram ? " + UIHologram" : ""),
    );
    if (!partial && shaders.frostVariants > 0) {
      markKit(stamp, { shadersOk: true, ...outputsOf("shadersOk") }, source);
    }
  }

  let textures: RunDbsFwFoilExtractResult["textures"];
  if (stepFresh("texturesOk")) {
    kitSkipped.textures = true;
    rawLog.info("── fw foil : textures — skip (kit stamp ok for this version)");
  } else {
    rawLog.info("── fw foil : shared plates (WebP + S3TC)");
    textures = await extractFusionWorldFoilTextures({
      bundlesDir,
      texturesDir,
      sidecarModulePath,
      force,
    });
    rawLog.info(
      `   textures : webp=${textures.webpWritten} s3tc=${textures.s3tcWritten} ` +
        `missing=${textures.missing.length} bc7skip=${textures.skippedBc7}`,
    );
    if (!partial && textures.missing.length === 0) {
      markKit(stamp, { texturesOk: true, ...outputsOf("texturesOk") }, source);
    }
  }

  let materials: RunDbsFwFoilExtractResult["materials"];
  if (stepFresh("materialsOk")) {
    kitSkipped.materials = true;
    rawLog.info(
      "── fw foil : matériaux — skip (kit stamp ok for this version)",
    );
  } else {
    rawLog.info("── fw foil : matériau entier par carte + défauts du shader");
    materials = extractFusionWorldCardMaterials({
      bundlesDir,
      foilDir: packFoil,
    });
    rawLog.info(
      `   matériaux : ${materials.materials} distincts pour ${materials.cards} cartes`,
    );
    const scene = syncFusionWorldScene({ bundlesDir, foilDir: packFoil });
    rawLog.info(
      scene.camera.distance.value === null
        ? "   scène : vue de carte non lue dans ce client, pose neutre"
        : `   scène : ${scene.camera.distance.source}`,
    );
    if (!partial && materials.cards > 0) {
      markKit(
        stamp,
        {
          materialsOk: true,
          kitRecipe: FOIL_KIT_ID,
          ...outputsOf("materialsOk"),
        },
        source,
      );
    }
  }

  let masks: RunDbsFwFoilExtractResult["masks"];
  if (stepFresh("masksOk")) {
    kitSkipped.masks = true;
    rawLog.info("── fw foil : masks — skip (kit stamp ok for this version)");
  } else {
    rawLog.info("── fw foil : per-card masks");
    masks = await extractFusionWorldCardMasks({
      bundlesDir,
      force,
      limit: opts.limit,
      onProgress: (done, total, current) => {
        if (done % 100 === 0 || done === total) {
          rawLog.info(
            `   masks ${done}/${total}  written ${current.written}  skipped ${current.skipped}`,
          );
        }
      },
    });
    rawLog.info(
      `   masks : written=${masks.written} skipped=${masks.skipped} failed=${masks.failed}`,
    );
    if (!partial && masks.failed === 0 && masks.written + masks.skipped > 0) {
      markKit(stamp, { masksOk: true, ...outputsOf("masksOk") }, source);
    }
  }

  let faces: RunDbsFwFoilExtractResult["faces"];
  if (stepFresh("facesOk", { facesRecipe: CLIENT_FACE_BAKE_ID })) {
    kitSkipped.faces = true;
    rawLog.info(
      "── fw foil : client faces — skip (already generated for this version)",
    );
  } else {
    rawLog.info("── fw foil : client faces (art.client + layers)");
    faces = await extractFusionWorldCardFaces({
      bundlesDir,
      force,
      limit: opts.limit,
      match: opts.match,
      onProgress: (done, total, current) => {
        if (done % 50 === 0 || done === total) {
          rawLog.info(
            `   faces ${done}/${total}  written ${current.written}  skipped ${current.skipped}`,
          );
        }
      },
    });
    rawLog.info(
      `   faces : written=${faces.written} skipped=${faces.skipped} failed=${faces.failed}`,
    );
    if (!partial && faces.failed === 0 && faces.written + faces.skipped > 0) {
      markKit(
        stamp,
        {
          facesOk: true,
          facesRecipe: CLIENT_FACE_BAKE_ID,
          ...outputsOf("facesOk"),
        },
        source,
      );
    }
  }

  return {
    skipped: false,
    source,
    cdnReused,
    kitVersion: stamp?.version,
    shaders,
    textures,
    materials,
    masks,
    faces,
    kitSkipped,
  };
}
