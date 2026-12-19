/**
 * Fichiers qu'écrit chaque étape du kit foil Fusion World, comptés sur disque.
 * La Sync enregistre le compte quand une étape finit (tampon `kit.outputs`) et
 * rejoue l'étape si le disque en a perdu depuis : le tampon seul ne prouve pas
 * que les fichiers sont encore là (ex-script `auditFusionWorldFoilDump`).
 */
import { existsSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";

import type { FwFoilKitStep } from "@/providers/dragonball/dbsfw/cdn/ensureClient";

export type FwKitOutputDirs = {
  /** `data/dragonball/fw/foil` */
  foilDir: string;
  /** `data/dragonball/fw/cards` */
  cardsDir: string;
};

/** Fichiers communs écrits par l'étape matériaux. */
const MATERIAL_FILES = ["cardMaterials.json", "shaderProps.json"] as const;

function countIn(dir: string, keep: (name: string) => boolean): number {
  if (!existsSync(dir)) return 0;
  return readdirSync(dir).filter(keep).length;
}

function countUnder(dir: string, keep: (name: string) => boolean): number {
  if (!existsSync(dir)) return 0;
  return readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((rel) =>
    keep(basename(rel)),
  ).length;
}

export function fwKitOutputCount(
  step: FwFoilKitStep,
  dirs: FwKitOutputDirs,
): number {
  switch (step) {
    case "shadersOk":
      return countIn(join(dirs.foilDir, "shaders"), (n) => n.endsWith(".frag"));
    case "texturesOk":
      return countIn(join(dirs.foilDir, "textures"), (n) =>
        /\.(webp|dxt[15])$/.test(n),
      );
    case "materialsOk":
      return MATERIAL_FILES.filter((f) => existsSync(join(dirs.foilDir, f)))
        .length;
    case "masksOk":
      return countUnder(
        dirs.cardsDir,
        (n) => n.startsWith("mask") && n.endsWith(".webp"),
      );
    case "facesOk":
      return countUnder(dirs.cardsDir, (n) => n.startsWith("art.client."));
  }
}
