/**
 * Scène de Master Duel (ADR-053) : la lumière du terrain, lue dans le client.
 * Ni la pose de la carte ni sa caméra n'y sont attestées : elles restent vides
 * et le moteur garde ses valeurs neutres.
 */
import type { AssetManager } from "unityfs-js";

import { rotateVector } from "@/core/render/foil/cardPose";
import {
  FOIL_SCENE_VERSION,
  type FoilSceneFile,
} from "@/core/render/foil/scene";

/** Objet du client qui porte les lumières du terrain. */
const FIELD_LIGHTS = "GlobalFieldLight";

export type ClientLight = {
  name: string;
  /** Objet parent, `null` à la racine. */
  parent: string | null;
  directional: boolean;
  color: readonly number[];
  intensity: number;
  /** Quaternion monde (x, y, z, w). */
  rotation: readonly number[];
};

type Pointer = { pathID?: bigint | number };
type Quaternion = { x: number; y: number; z: number; w: number };
type TransformObject = {
  gameObject?: Pointer;
  father?: Pointer;
  localRotation?: Quaternion;
};

const NOT_FOUND = { value: null, source: null } as const;
const round = (value: number) => Number(value.toFixed(6));

export function buildMasterDuelScene(
  lights: readonly ClientLight[],
  file: string,
): FoilSceneFile {
  // URP : la lumière principale est la directionnelle la plus forte.
  const main = lights
    .filter((light) => light.directional && light.parent === FIELD_LIGHTS)
    .sort((a, b) => b.intensity - a.intensity)[0];
  const source = main && `${file} / ${FIELD_LIGHTS}/${main.name}, Light`;
  const forward = main && rotateVector(main.rotation, [0, 0, 1]);
  return {
    version: FOIL_SCENE_VERSION,
    mesh: { uvRect: NOT_FOUND, size: NOT_FOUND },
    pose: { rest: NOT_FOUND },
    camera: { distance: NOT_FOUND, fovDeg: NOT_FOUND },
    propertyBlock:
      main && source && forward
        ? {
            // URP y range la direction vers la lumière.
            _MainLightPosition: {
              value: [...forward.map((axis) => round(-axis)), 0],
              source: `${source} et Transform`,
            },
            _MainLightColor: {
              value: [
                ...main.color
                  .slice(0, 3)
                  .map((channel) => round(channel * main.intensity)),
                1,
              ],
              source,
            },
          }
        : {},
    globals: {},
  };
}

/**
 * Lumières allumées du client. `unityfs-js` ne décode pas cette classe : les
 * champs sont lus à leur place dans l'objet d'Unity 6000.
 */
export function readClientLights(am: AssetManager): ClientLight[] {
  const keyOf = (file: unknown, id: bigint | number | undefined) =>
    `${files.get(file) ?? files.set(file, files.size).get(file)}:${id}`;
  const files = new Map<unknown, number>();
  const infos = (type: string) =>
    am.getObjectInfosByClass(type) as unknown as {
      pathID: bigint | number;
      assetFile?: unknown;
      object?: unknown;
    }[];

  const names = new Map<string, string>();
  for (const info of infos("GameObject")) {
    const { name } = (info.object ?? {}) as { name?: string };
    names.set(keyOf(info.assetFile, info.pathID), name ?? "");
  }
  const byObject = new Map<string, TransformObject>();
  const byId = new Map<string, TransformObject>();
  for (const info of infos("Transform")) {
    const transform = (info.object ?? {}) as TransformObject;
    byId.set(keyOf(info.assetFile, info.pathID), transform);
    byObject.set(
      keyOf(info.assetFile, transform.gameObject?.pathID),
      transform,
    );
  }

  return infos("Light").flatMap(({ assetFile, object }) => {
    const raw = (object as { _raw?: Uint8Array } | undefined)?._raw;
    if (!raw || raw.byteLength < 40) return [];
    const bytes = Buffer.from(raw);
    const owner = keyOf(assetFile, bytes.readBigInt64LE(4));
    const transform = byObject.get(owner);
    if (!transform?.localRotation || bytes.readUInt8(12) !== 1) return [];
    const parent = byId.get(keyOf(assetFile, transform.father?.pathID));
    const { x, y, z, w } = transform.localRotation;
    return [
      {
        name: names.get(owner) ?? "",
        parent: parent
          ? (names.get(keyOf(assetFile, parent.gameObject?.pathID)) ?? null)
          : null,
        directional: bytes.readInt32LE(16) === 1,
        color: [20, 24, 28, 32].map((at) => bytes.readFloatLE(at)),
        intensity: bytes.readFloatLE(36),
        rotation: [x, y, z, w],
      },
    ];
  });
}
