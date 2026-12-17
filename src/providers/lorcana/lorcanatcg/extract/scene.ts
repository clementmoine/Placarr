/**
 * Scène du client Lorcana (ADR-053). Ses cartes sont des images d'interface :
 * ni maillage ni caméra à lire, seulement ce que le client tire du mouvement de
 * l'appareil (`effects/lorcana/clientMotion.ts`).
 */

import { execFileSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

import {
  FOIL_SCENE_VERSION,
  type FoilSceneFile,
} from "@/core/render/foil/scene";
import { LORCANA_CLIENT_MOTION } from "@/effects/lorcana/clientMotion";
import { writeJsonFile } from "@/lib/fs/jsonFile";
import { il2cppFloatConstants } from "@/lib/unity/il2cppMetadata";

const METADATA = "assets/bin/Data/Managed/Metadata/global-metadata.dat";
const NOT_FOUND = { value: null, source: null } as const;

/** `constants` : les constantes flottantes d'une classe, `null` si absente. */
export function buildLorcanaScene(
  constants: (type: string) => Record<string, number> | null,
): FoilSceneFile {
  const { tilt, rotation } = LORCANA_CLIENT_MOTION;
  const file = path.basename(METADATA);

  const tiltNames = [...tilt.factors, tilt.smoothTime];
  const tiltValues = constants(tilt.type);
  const factors = tilt.factors.map((name) => tiltValues?.[name]);
  const tiltSmooth = tiltValues?.[tilt.smoothTime];
  const tiltKnown = [...factors, tiltSmooth].every((n) => n !== undefined);

  const uprightLimit = constants(rotation.type)?.[rotation.uprightLimit];

  return {
    version: FOIL_SCENE_VERSION,
    mesh: { uvRect: NOT_FOUND, size: NOT_FOUND },
    pose: { rest: NOT_FOUND },
    camera: { distance: NOT_FOUND, fovDeg: NOT_FOUND },
    propertyBlock: {},
    globals: {},
    motion: {
      tiltPhase: tiltKnown
        ? {
            value: {
              rest: tilt.rest,
              perRadian: factors.reduce<number>((a, b) => a * b!, 1),
              smoothTime: tiltSmooth!,
            },
            source: `${file} / ${tilt.type} : ${tiltNames.join(", ")} ; repos : Recenter`,
          }
        : NOT_FOUND,
      deviceRotation:
        uprightLimit === undefined
          ? NOT_FOUND
          : {
              value: {
                uprightLimit,
                smoothTime: rotation.smoothTime,
                buckets: rotation.buckets,
              },
              source: `${file} / ${rotation.type} : ${rotation.uprightLimit} ; paliers : BucketRotationProvider..ctor`,
            },
    },
  };
}

/** Le fichier de métadonnées du client, dans le premier APK qui le porte. */
function readMetadata(apksDir: string): Uint8Array | null {
  if (!existsSync(apksDir)) return null;
  for (const name of readdirSync(apksDir).sort()) {
    if (!name.toLowerCase().endsWith(".apk")) continue;
    try {
      return execFileSync("unzip", ["-p", path.join(apksDir, name), METADATA], {
        maxBuffer: 256 * 1024 * 1024,
        stdio: ["ignore", "pipe", "ignore"],
      });
    } catch {
      // Cet APK ne le porte pas.
    }
  }
  return null;
}

/** Écrit `foil/scene.json` depuis les APK posés sous staging. */
export function syncLorcanaScene(opts: {
  apksDir: string;
  foilDir: string;
}): FoilSceneFile {
  const metadata = readMetadata(opts.apksDir);
  const scene = buildLorcanaScene((type) =>
    metadata ? il2cppFloatConstants(metadata, type) : null,
  );
  writeJsonFile(path.join(opts.foilDir, "scene.json"), scene);
  return scene;
}
