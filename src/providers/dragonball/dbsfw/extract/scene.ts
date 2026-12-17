/**
 * Scène du client Fusion World (ADR-053), lue dans la vue que le pack déclare
 * (`effects/dbsfw/clientView.ts`) : maillage, pose et caméra de la carte. Une
 * valeur n'entre dans `scene.json` qu'avec le bundle et l'objet qui la portent.
 */

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import {
  rotateVector,
  type CardBasis,
  type Vec3,
} from "@/core/render/foil/cardPose";
import {
  FOIL_SCENE_VERSION,
  type FoilSceneFile,
} from "@/core/render/foil/scene";
import { DBS_FW_CLIENT_CARD_VIEW } from "@/effects/dbsfw/clientView";
import { writeJsonFile } from "@/lib/fs/jsonFile";
import {
  archiveName,
  externalArchives,
  iterClassTreeEntries,
  loadUnityFs,
} from "@/lib/unity/loadUnityFs";
import { meshFaceFromTree, type MeshFace } from "@/lib/unity/meshFace";
import { readPrefabView, type PrefabView } from "@/lib/unity/prefabView";

const MESH = 43;
const NOT_FOUND = { value: null, source: null } as const;
/** Écart toléré, en unités d'objet : la carte est centrée et de face, ou non. */
const TOLERANCE = 1e-3;

/** Arrondi au millionième, sans zéro négatif. */
const round = (value: number) => Math.round(value * 1e6) / 1e6 + 0;
const clean = (axis: Vec3) => axis.map(round) as unknown as Vec3;
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Base monde de la face : celle du mesh, tournée comme l'objet qui le porte. */
function worldBasis(view: PrefabView, face: MeshFace): CardBasis {
  const turn = (axis: Vec3) => clean(rotateVector(view.face.rotation, axis));
  return {
    tangent: turn(face.basis.tangent),
    bitangent: turn(face.basis.bitangent),
    normal: turn(face.basis.normal),
  };
}

/**
 * Distance de l'œil à la face, en unités d'objet du mesh. `null` quand l'œil
 * n'est pas sur la normale de la face : le moteur ne sait pas rendre ce cas.
 */
function eyeDistance(view: PrefabView, normal: Vec3): number | null {
  const scale = view.face.scale;
  if (!scale) return null;
  const toEye = view.camera.position.map(
    (c, i) => (c - view.face.position[i]!) / scale,
  ) as unknown as Vec3;
  const along = dot(toEye, normal);
  const aside = Math.sqrt(Math.max(dot(toEye, toEye) - along * along, 0));
  return along > 0 && aside < TOLERANCE ? along : null;
}

export function buildFusionWorldScene(
  view: PrefabView | null,
  face: MeshFace | null,
  declared: typeof DBS_FW_CLIENT_CARD_VIEW = DBS_FW_CLIENT_CARD_VIEW,
): FoilSceneFile {
  const mesh = `${declared.meshBundle}, Mesh ${face?.mesh}`;
  const place = `${declared.bundle}, ${declared.root}`;
  const rest = view && face ? worldBasis(view, face) : null;
  const distance = view && rest ? eyeDistance(view, rest.normal) : null;
  return {
    version: FOIL_SCENE_VERSION,
    mesh: {
      uvRect: face ? { value: face.uvRect, source: mesh } : NOT_FOUND,
      size: face ? { value: face.size, source: mesh } : NOT_FOUND,
      face: face ? { value: face.basis, source: mesh } : NOT_FOUND,
    },
    pose: {
      rest: rest
        ? { value: rest, source: `${place} / ${declared.face}` }
        : NOT_FOUND,
    },
    camera: {
      distance:
        distance === null
          ? NOT_FOUND
          : {
              value: round(distance),
              source: `${place} : de ${declared.camera} à ${declared.face}, ramenée à l'échelle ${round(view!.face.scale!)} de la carte`,
            },
      fovDeg: view
        ? { value: view.camera.fovDeg, source: `${place} / ${declared.camera}` }
        : NOT_FOUND,
    },
    propertyBlock: {},
    globals: {},
  };
}

function readScene(bundlesDir: string): FoilSceneFile {
  const declared = DBS_FW_CLIENT_CARD_VIEW;
  const open = (file: string) => {
    const full = path.join(bundlesDir, file);
    return existsSync(full) ? loadUnityFs(readFileSync(full)) : null;
  };
  const prefab = open(declared.bundle);
  const view = prefab && readPrefabView(prefab, declared);
  const meshes = view && open(declared.meshBundle);
  // Le maillage doit être celui que la vue cite, pas un homonyme.
  const cited =
    view && meshes
      ? externalArchives(prefab)[view.mesh.fileId - 1] === archiveName(meshes)
      : false;
  if (!view || !meshes || !cited) return buildFusionWorldScene(view, null);
  for (const { tree, pathId } of iterClassTreeEntries(meshes, MESH)) {
    if (pathId === view.mesh.pathId) {
      return buildFusionWorldScene(view, meshFaceFromTree(tree));
    }
  }
  return buildFusionWorldScene(view, null);
}

/** Écrit `foil/scene.json` depuis les bundles posés sous staging. */
export function syncFusionWorldScene(opts: {
  bundlesDir: string;
  foilDir: string;
}): FoilSceneFile {
  const scene = readScene(opts.bundlesDir);
  writeJsonFile(path.join(opts.foilDir, "scene.json"), scene);
  return scene;
}
