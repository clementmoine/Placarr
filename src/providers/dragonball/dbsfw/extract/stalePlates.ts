/**
 * Plaques de cadre d'un passage d'extraction précédent.
 *
 * Un full-art Front+Middle n'a pas de FrameTex (`frostUsesFrame` faux) : le
 * passage n'écrit pas `layer.frame*`. Un fichier laissé par une extraction
 * antérieure serait pourtant servi par `dbsFwLayerSurfaces`, et le cadre
 * blanc standard recouvrirait l'illustration dans le WebGL.
 */

import { existsSync, unlinkSync } from "node:fs";
import path from "node:path";

const FRAME_PLATE_KEYS = [
  "frame",
  "frameTop",
  "frameS3tc",
  "frameTopS3tc",
] as const;

export type FwFramePlateFiles = Record<
  (typeof FRAME_PLATE_KEYS)[number],
  string
>;

/** Supprime les plaques de cadre non réécrites ; renvoie les fichiers retirés. */
export function pruneStaleFramePlates(
  dir: string,
  files: FwFramePlateFiles,
  written: Record<keyof FwFramePlateFiles, boolean>,
): string[] {
  const removed: string[] = [];
  // Only the frame keys: callers pass the whole layer-file record
  // (picture, text, middle…), which must never be pruned here.
  for (const key of FRAME_PLATE_KEYS) {
    if (written[key]) continue;
    const file = path.join(dir, files[key]);
    if (!existsSync(file)) continue;
    unlinkSync(file);
    removed.push(files[key]);
  }
  return removed;
}
