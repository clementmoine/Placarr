/** Chemins de l'app Neuron sous le staging du pack Yu-Gi-Oh!. */
import path from "node:path";

import { packStagingDir } from "@/lib/packPaths";

import { YUGIOH_PACK_ID } from "../../pack";

/** Dossier de travail de l'app Neuron : `data/yugioh/staging/app-neuron/`. */
export function neuronStagingDir(): string {
  return path.join(packStagingDir(YUGIOH_PACK_ID), "app-neuron");
}
