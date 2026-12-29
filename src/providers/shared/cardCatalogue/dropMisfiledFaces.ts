/**
 * Retire des rectos rangés sous une langue qui n'est pas la leur : le fichier
 * et sa ligne d'index. L'affichage reprend alors la face d'une autre langue en
 * le disant (`artLocaleFrom`), au lieu de la faire passer pour la bonne.
 */
import { existsSync, rmSync } from "node:fs";
import path from "node:path";

import { cardDiskIdFromPrintKey } from "@/lib/packAssetUrls";
import { packCardDir } from "@/lib/packPaths";

import type { LocalPrintsIndex } from "./localPrintsIndex";

export function dropMisfiledFaces(
  index: Pick<LocalPrintsIndex, "clearArts">,
  packId: string,
  faces: readonly { printKey: string; lang: string; art: string }[],
): { files: number } {
  let files = 0;
  for (const { printKey, lang, art } of faces) {
    const disk = cardDiskIdFromPrintKey(printKey, lang);
    const file = disk && path.join(packCardDir(packId, disk), art);
    if (!file || !existsSync(file)) continue;
    rmSync(file);
    files += 1;
  }
  index.clearArts(faces);
  return { files };
}
