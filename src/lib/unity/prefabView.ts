/**
 * Une vue de carte dans un prefab Unity à typetrees : la caméra perspective,
 * et la face qu'elle filme, replacées dans le monde par leur chaîne de
 * `Transform`. Aucun nom de jeu : l'appelant donne les noms à suivre.
 */

import type { Vec3 } from "@/core/render/foil/cardPose";
import { rotateVector } from "@/core/render/foil/cardPose";
import {
  iterClassTreeEntries,
  type LoadedUnityFs,
  type UnityTypeTree,
} from "@/lib/unity/loadUnityFs";

const GAME_OBJECT = 1;
const TRANSFORM = 4;
const CAMERA = 20;
const MESH_FILTER = 33;
const RECT_TRANSFORM = 224;

/** Noms d'objets : la racine, puis des chemins sous elle (`A/B/C`). */
export type PrefabViewDeclaration = {
  root: string;
  camera: string;
  face: string;
};

export type Placement = {
  position: Vec3;
  rotation: readonly [number, number, number, number];
  /** Échelle cumulée ; `null` quand les axes ne s'accordent pas. */
  scale: number | null;
};

export type PrefabView = {
  camera: Placement & { fovDeg: number };
  face: Placement;
  /** `Mesh` de la face : fichier externe (0 : le bundle même) et identifiant. */
  mesh: { fileId: number; pathId: string };
};

type Pointer = { m_FileID?: number; m_PathID?: bigint | number | string };
type Xyz = { x?: number; y?: number; z?: number; w?: number };

const idOf = (pointer: unknown) =>
  String((pointer as Pointer | undefined)?.m_PathID ?? "0");

const xyz = (raw: unknown): Vec3 => {
  const v = (raw ?? {}) as Xyz;
  return [v.x ?? 0, v.y ?? 0, v.z ?? 0];
};

function multiply(
  a: Placement["rotation"],
  b: Placement["rotation"],
): Placement["rotation"] {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

function readIndex(loaded: LoadedUnityFs, classId: number) {
  const out = new Map<string, UnityTypeTree>();
  for (const { tree, pathId } of iterClassTreeEntries(loaded, classId)) {
    if (pathId) out.set(pathId, tree);
  }
  return out;
}

/** La vue déclarée, ou `null` dès qu'un de ses maillons manque. */
export function readPrefabView(
  loaded: LoadedUnityFs,
  declared: PrefabViewDeclaration,
): PrefabView | null {
  const objects = readIndex(loaded, GAME_OBJECT);
  const transforms = new Map([
    ...readIndex(loaded, TRANSFORM),
    ...readIndex(loaded, RECT_TRANSFORM),
  ]);
  const nameOf = (transform: UnityTypeTree) =>
    objects.get(idOf(transform.m_GameObject))?.m_Name;

  const roots = [...transforms.values()].filter(
    (t) => idOf(t.m_Father) === "0" && nameOf(t) === declared.root,
  );
  // Deux racines du même nom : on ne saurait pas laquelle le client montre.
  if (roots.length !== 1) return null;

  const chainTo = (names: string): UnityTypeTree[] | null => {
    const chain = [roots[0]!];
    for (const name of names.split("/")) {
      const children =
        (chain.at(-1)!.m_Children as Pointer[] | undefined) ?? [];
      const found = children
        .map((child) => transforms.get(idOf(child)))
        .filter((t): t is UnityTypeTree => !!t && nameOf(t) === name);
      if (found.length !== 1) return null;
      chain.push(found[0]!);
    }
    return chain;
  };

  const placed = (chain: readonly UnityTypeTree[]): Placement => {
    let position: Vec3 = [0, 0, 0];
    let rotation: Placement["rotation"] = [0, 0, 0, 1];
    let scale: number | null = 1;
    for (const transform of chain) {
      const local = xyz(transform.m_LocalPosition);
      const factor: number = scale ?? 1;
      const moved = rotateVector(
        rotation,
        local.map((c) => c * factor) as unknown as Vec3,
      );
      position = position.map((c, i) => c + moved[i]!) as unknown as Vec3;
      const q = (transform.m_LocalRotation ?? {}) as Xyz;
      rotation = multiply(rotation, [q.x ?? 0, q.y ?? 0, q.z ?? 0, q.w ?? 1]);
      const [sx, sy, sz] = xyz(transform.m_LocalScale);
      const uniform = Math.abs(sx - sy) < 1e-5 && Math.abs(sx - sz) < 1e-5;
      scale = scale !== null && uniform && sx > 0 ? scale * sx : null;
    }
    return { position, rotation, scale };
  };

  const componentOf = (classId: number, transform: UnityTypeTree) =>
    [...readIndex(loaded, classId).values()].find(
      (component) =>
        idOf(component.m_GameObject) === idOf(transform.m_GameObject),
    );

  const cameraChain = chainTo(declared.camera);
  const faceChain = chainTo(declared.face);
  if (!cameraChain || !faceChain) return null;
  const camera = componentOf(CAMERA, cameraChain.at(-1)!);
  const filter = componentOf(MESH_FILTER, faceChain.at(-1)!);
  const fovDeg = Number(camera?.["field of view"]);
  if (!camera || camera.orthographic || !(fovDeg > 0) || !filter) return null;
  const mesh = filter.m_Mesh as Pointer | undefined;
  return {
    camera: { ...placed(cameraChain), fovDeg },
    face: placed(faceChain),
    mesh: { fileId: Number(mesh?.m_FileID ?? 0), pathId: idOf(mesh) },
  };
}
