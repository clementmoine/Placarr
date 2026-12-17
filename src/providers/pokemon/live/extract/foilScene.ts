/**
 * Scène du client Live (ADR-053) : ce que l'extraction écrit dans
 * `data/<pack>/foil/scene.json` pour le rendu. Une valeur n'y entre qu'avec
 * le fichier et le symbole du client qui la portent.
 */

import path from "node:path";

import { basisFacingCamera, type CardBasis } from "@/core/render/foil/cardPose";
import {
  FOIL_SCENE_VERSION,
  type FoilAttested,
  type FoilSceneFile,
} from "@/core/render/foil/scene";
import { readJsonFileIfExists, writeJsonFile } from "@/lib/fs/jsonFile";
import type { CardQuadPayload } from "@/lib/unity/cardQuad";
import {
  readClientShaderState,
  type CardRectRecipe,
  type ClientShaderState,
} from "@/lib/unity/clientShaderState";
import type { CardContext } from "@/lib/unity/serializedInstances";
import { pokemonClientDataDir } from "@/providers/pokemon/live/cdn/desktopClient";

export const FOIL_SCENE_FILE = "scene.json";

type SceneQuad = Pick<CardQuadPayload, "mesh" | "uvRect" | "source">;

/** Scripts du client Live qui posent une carte dans un rectangle d'interface. */
const CARD_RECTS: CardRectRecipe = {
  baseClass: "CardRectTransformMover",
  sizeType: "Card3D",
  width: "cardWidth",
  height: "cardHeight",
};

const sameRotation = (a: readonly number[], b: readonly number[]) =>
  a.every((value, i) => Math.abs(value - (b[i] ?? 0)) < 1e-4);

/** Composantes arrondies au millionième, sans zéro négatif. */
const clean = (axis: readonly number[]) =>
  axis.map((value) => Math.round(value * 1e6) / 1e6 + 0) as unknown as [
    number,
    number,
    number,
  ];

/**
 * Pose de la carte au repos : elle fait face à la caméra de sa vue (canevas en
 * mode caméra). Le client a plusieurs vues ; la pose écrite est celle de la vue
 * où la carte est la plus grande à l'écran, et la preuve dit combien de vues
 * la partagent.
 */
export function restPoseFromViews(
  views: readonly CardContext[],
): FoilAttested<CardBasis> {
  const largest = [...views].sort(
    (a, b) => b.view.screenFraction - a.view.screenFraction,
  )[0];
  if (!largest) return { value: null, source: null };
  const rotation = largest.cameraRotation;
  const shared = views.filter((view) =>
    sameRotation(view.cameraRotation, rotation),
  ).length;
  const basis = basisFacingCamera(rotation);
  return {
    value: {
      tangent: clean(basis.tangent),
      bitangent: clean(basis.bitangent),
      normal: clean(basis.normal),
    },
    source: `${largest.file}, ${largest.canvas} / ${largest.rect}, caméra ${largest.camera} de rotation (${clean(rotation).join(", ")}) : la carte lui fait face ; vue où la carte est la plus grande à l'écran, même pose pour ${shared} vues sur ${views.length}`,
  };
}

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
    pose: client
      ? { rest: restPoseFromViews(client.cardViews) }
      : (previous?.pose ?? { rest: { value: null, source: null } }),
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
    ? await readClientShaderState(
        dataDir,
        path.join(opts.foilDir, "shaders"),
        CARD_RECTS,
      )
    : null;
  const previous = previousScene(file);
  const next = buildFoilScene({ quad: opts.quad, client }, previous);
  if (JSON.stringify(previous) !== JSON.stringify(next)) {
    writeJsonFile(file, next);
  }
  return next;
}
