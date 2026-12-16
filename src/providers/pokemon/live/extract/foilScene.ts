/**
 * Scène du client Live (ADR-053) : ce que l'extraction écrit dans
 * `data/<pack>/foil/scene.json` pour le rendu. Une valeur n'y entre qu'avec
 * le fichier et le symbole du client qui la portent.
 */

import { existsSync } from "node:fs";
import path from "node:path";

import {
  FOIL_SCENE_VERSION,
  type FoilSceneFile,
} from "@/core/render/foil/scene";
import { readJsonFile, writeJsonFile } from "@/lib/fs/jsonFile";
import type { CardQuadPayload } from "@/lib/unity/cardQuad";

export const FOIL_SCENE_FILE = "scene.json";

/** Le rectangle d'UV du mesh de carte, tel que lu dans le client. */
export function foilSceneFromCardQuad(
  quad: Pick<CardQuadPayload, "mesh" | "uvRect" | "source"> | null,
): FoilSceneFile {
  if (!quad) {
    return {
      version: FOIL_SCENE_VERSION,
      mesh: { uvRect: { value: null, source: null } },
    };
  }
  const { u0, v0, u1, v1 } = quad.uvRect;
  return {
    version: FOIL_SCENE_VERSION,
    mesh: {
      uvRect: {
        value: { u0, u1, v0, v1 },
        source: [quad.source, `mesh ${quad.mesh}`].filter(Boolean).join(", "),
      },
    },
  };
}

/**
 * Écrit `scene.json` à côté de `card-uv-rect.json`, du même mesh. Ne réécrit
 * pas un fichier déjà à jour ; sans mesh lu, ne touche à rien.
 */
export function syncFoilSceneFile(
  foilDir: string,
  quad: CardQuadPayload | null,
): string | null {
  if (!quad) return null;
  const file = path.join(foilDir, FOIL_SCENE_FILE);
  const next = foilSceneFromCardQuad(quad);
  if (existsSync(file)) {
    try {
      if (JSON.stringify(readJsonFile(file)) === JSON.stringify(next)) {
        return file;
      }
    } catch {
      // Illisible : réécrit.
    }
  }
  writeJsonFile(file, next);
  return file;
}
