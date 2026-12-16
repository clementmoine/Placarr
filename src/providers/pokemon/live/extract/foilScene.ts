/**
 * Scène du client Live (ADR-053) : ce que l'extraction écrit dans
 * `data/<pack>/foil/scene.json` pour le rendu. Une valeur n'y entre qu'avec
 * le fichier et le symbole du client qui la portent.
 */

import path from "node:path";

import {
  FOIL_SCENE_VERSION,
  type FoilSceneFile,
} from "@/core/render/foil/scene";
import { readJsonFileIfExists, writeJsonFile } from "@/lib/fs/jsonFile";
import type { CardQuadPayload } from "@/lib/unity/cardQuad";
import {
  readClientShaderState,
  type ClientShaderState,
} from "@/lib/unity/clientShaderState";
import { pokemonClientDataDir } from "@/providers/pokemon/live/cdn/desktopClient";

export const FOIL_SCENE_FILE = "scene.json";

type SceneQuad = Pick<CardQuadPayload, "mesh" | "uvRect" | "source">;

/**
 * La scène lue dans le client. Ce qui n'a pas été lu cette fois (mesh ou code
 * managé absent de la machine) garde ce que `previous` portait déjà.
 */
export function buildFoilScene(
  read: { quad: SceneQuad | null; client: ClientShaderState | null },
  previous: Partial<FoilSceneFile> | null = null,
): FoilSceneFile {
  const { quad, client } = read;
  return {
    version: FOIL_SCENE_VERSION,
    mesh: quad
      ? {
          uvRect: {
            value: {
              u0: quad.uvRect.u0,
              u1: quad.uvRect.u1,
              v0: quad.uvRect.v0,
              v1: quad.uvRect.v1,
            },
            source: [quad.source, `mesh ${quad.mesh}`]
              .filter(Boolean)
              .join(", "),
          },
        }
      : (previous?.mesh ?? { uvRect: { value: null, source: null } }),
    propertyBlock: client?.propertyBlock ?? previous?.propertyBlock ?? {},
    globals: client?.globals ?? previous?.globals ?? {},
  };
}

function previousScene(file: string): Partial<FoilSceneFile> | null {
  try {
    return readJsonFileIfExists<Partial<FoilSceneFile>>(file);
  } catch {
    // Illisible : réécrit.
    return null;
  }
}

/**
 * Écrit `scene.json` : le mesh déjà lu, plus ce que le code du client posé
 * sous staging donne. À appeler une fois les fragments extraits, dont les
 * uniformes disent quoi chercher. Ne réécrit pas un fichier déjà à jour.
 */
export async function syncFoilSceneFile(opts: {
  foilDir: string;
  stagingDir: string;
  quad: SceneQuad | null;
}): Promise<FoilSceneFile> {
  const file = path.join(opts.foilDir, FOIL_SCENE_FILE);
  const dataDir = pokemonClientDataDir(opts.stagingDir);
  const client = dataDir
    ? await readClientShaderState(dataDir, path.join(opts.foilDir, "shaders"))
    : null;
  const previous = previousScene(file);
  const next = buildFoilScene({ quad: opts.quad, client }, previous);
  if (JSON.stringify(previous) !== JSON.stringify(next)) {
    writeJsonFile(file, next);
  }
  return next;
}
