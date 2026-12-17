/**
 * Scène d'un client foil (ADR-053) : ce qu'un fragment extrait attend autour
 * de lui (mesh, pose, caméra, lumière, globaux), lu dans le client par
 * l'extraction du pack et rangé dans `data/<pack>/foil/scene.json`.
 *
 * Le pack attache la scène à ses matériaux (`FoilMaterial.scene`) ; le
 * renderer l'applique sans savoir de quel jeu elle vient. Sont branchés le
 * mesh (UV et taille), la pose de la carte, sa caméra, le bloc de propriétés et les
 * globaux de shader ; les autres notions arrivent tranche par tranche.
 */

import type { UvRect } from "@/core/render/unity/cardCrop";

import type { CardBasis, CardViewpoint, Vec3 } from "./cardPose";
import type { FoilDeviceRotationLaw, FoilTiltPhaseLaw } from "./clientMotion";

/**
 * Une valeur de scène et sa preuve (fichier et symbole du client).
 * `value: null` : non trouvée, le moteur garde son comportement neutre.
 * `source: null` avec une valeur : déclaration manuelle d'un pack, non
 * attestée. L'extraction n'écrit jamais ce cas.
 */
export type FoilAttested<T> = { value: T | null; source: string | null };

/**
 * Loi d'un global de temps que le client cumule à chaque image :
 * `(Σ dt × speed) % wrap`, en secondes.
 */
export type FoilTimeLaw = { speed: number; wrap: number };

export type FoilScene = {
  mesh: {
    /**
     * Rectangle des UV du mesh de carte sur sa texture. Les fragments
     * calculent leurs motifs dans ces UV, pas dans 0..1.
     */
    uvRect: FoilAttested<UvRect>;
    /** Taille de la face, en unités d'objet du mesh. */
    size: FoilAttested<{ width: number; height: number }>;
    /**
     * Sens de la face en espace objet : u croissant, v croissant, normale.
     * Absent ou `null` : X, Y et +Z.
     */
    face?: FoilAttested<CardBasis>;
  };
  pose: {
    /**
     * Base monde de la carte au repos, dans le repère du client : celui de sa
     * lumière et de ses globaux. La carte pivote autour de cette pose.
     */
    rest: FoilAttested<CardBasis>;
  };
  /** Caméra perspective de la même vue, sur la normale de repos. */
  camera: {
    /** Distance à la carte, en unités d'objet du mesh. */
    distance: FoilAttested<number>;
    /**
     * Champ vertical, en degrés. Déjà compris dans la distance ; le rendu ne
     * projette pas la carte et n'en fait rien de plus.
     */
    fovDeg: FoilAttested<number>;
  };
  /**
   * Valeurs que le client pose par bloc de propriétés sur toute carte, par nom
   * d'uniforme. Elles priment sur la fiche du matériau.
   */
  propertyBlock: Record<string, FoilAttested<number | number[]>>;
  /** Globaux de shader que le client pilote par le temps, par nom. */
  globals: Record<string, FoilAttested<FoilTimeLaw>>;
  /**
   * Facteurs de vitesse constants que des fragments multiplient par `_Time`,
   * par nom d'uniforme.
   */
  speedFactors?: Record<string, FoilAttested<number>>;
  /** Ce que le client tire du mouvement de l'appareil, quand il en tire. */
  motion?: {
    /** Phase de défilement (`_Tilt`). */
    tiltPhase: FoilAttested<FoilTiltPhaseLaw>;
    /** Orientation par paliers (`_DeviceRotationDegrees`). */
    deviceRotation: FoilAttested<FoilDeviceRotationLaw>;
  };
};

/** Forme de `scene.json`. */
export type FoilSceneFile = FoilScene & { version: number };

export const FOIL_SCENE_VERSION = 1;

const UNKNOWN = { value: null, source: null } as const;

function record(raw: unknown): Record<string, unknown> | null {
  return raw && typeof raw === "object"
    ? (raw as Record<string, unknown>)
    : null;
}

function uvRect(raw: unknown): UvRect | null {
  const r = record(raw);
  if (!r) return null;
  const { u0, v0, u1, v1 } = r;
  if (
    ![u0, v0, u1, v1].every((n) => typeof n === "number" && Number.isFinite(n))
  ) {
    return null;
  }
  const rect = { u0, v0, u1, v1 } as UvRect;
  return rect.u1 > rect.u0 && rect.v1 > rect.v0 ? rect : null;
}

function vec3(raw: unknown): Vec3 | null {
  return Array.isArray(raw) &&
    raw.length === 3 &&
    raw.every((n) => typeof n === "number" && Number.isFinite(n))
    ? (raw as unknown as Vec3)
    : null;
}

/** Trois axes unitaires et perpendiculaires, sinon rien. */
function cardBasis(raw: unknown): CardBasis | null {
  const r = record(raw);
  const tangent = vec3(r?.tangent);
  const bitangent = vec3(r?.bitangent);
  const normal = vec3(r?.normal);
  if (!tangent || !bitangent || !normal) return null;
  const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const near = (value: number, target: number) =>
    Math.abs(value - target) < 1e-3;
  const orthonormal =
    [tangent, bitangent, normal].every((axis) => near(dot(axis, axis), 1)) &&
    near(dot(tangent, bitangent), 0) &&
    near(dot(tangent, normal), 0) &&
    near(dot(bitangent, normal), 0);
  return orthonormal ? { tangent, bitangent, normal } : null;
}

const positive = (raw: unknown): number | null =>
  typeof raw === "number" && Number.isFinite(raw) && raw > 0 ? raw : null;

const fieldOfView = (raw: unknown): number | null => {
  const degrees = positive(raw);
  return degrees !== null && degrees < 180 ? degrees : null;
};

function meshSize(raw: unknown): { width: number; height: number } | null {
  const size = record(raw);
  const width = positive(size?.width);
  const height = positive(size?.height);
  return width !== null && height !== null ? { width, height } : null;
}

function blockValue(raw: unknown): number | number[] | null {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  return Array.isArray(raw) &&
    raw.length > 0 &&
    raw.every((n) => typeof n === "number" && Number.isFinite(n))
    ? (raw as number[])
    : null;
}

function finite(raw: unknown): number | null {
  return typeof raw === "number" && Number.isFinite(raw) ? raw : null;
}

function timeLaw(raw: unknown): FoilTimeLaw | null {
  const law = record(raw);
  const { speed, wrap } = law ?? {};
  return typeof speed === "number" &&
    Number.isFinite(speed) &&
    typeof wrap === "number" &&
    Number.isFinite(wrap) &&
    wrap > 0
    ? { speed, wrap }
    : null;
}

function tiltPhaseLaw(raw: unknown): FoilTiltPhaseLaw | null {
  const law = record(raw);
  const rest = blockValue(law?.rest);
  const perRadian = finite(law?.perRadian);
  const smoothTime = positive(law?.smoothTime);
  return Array.isArray(rest) &&
    rest.length === 2 &&
    perRadian !== null &&
    smoothTime !== null
    ? { rest: [rest[0]!, rest[1]!], perRadian, smoothTime }
    : null;
}

function deviceRotationLaw(raw: unknown): FoilDeviceRotationLaw | null {
  const law = record(raw);
  const uprightLimit = positive(law?.uprightLimit);
  const smoothTime = positive(law?.smoothTime);
  const listed = Array.isArray(law?.buckets) ? law.buckets : [];
  const buckets = listed.flatMap((entry: unknown) => {
    const bucket = record(entry);
    const degrees = finite(bucket?.degrees);
    return degrees === null
      ? []
      : [{ min: finite(bucket?.min), max: finite(bucket?.max), degrees }];
  });
  return uprightLimit !== null && smoothTime !== null && buckets.length > 0
    ? { uprightLimit, smoothTime, buckets }
    : null;
}

/** Une entrée `{ value, source }` ; illisible, elle vaut « non trouvée ». */
function attested<T>(
  raw: unknown,
  read: (value: unknown) => T | null,
): FoilAttested<T> {
  const entry = record(raw);
  const value = read(entry?.value);
  if (value === null) return UNKNOWN;
  const source = typeof entry?.source === "string" ? entry.source : null;
  return { value, source };
}

function attestedByName<T>(
  raw: unknown,
  read: (value: unknown) => T | null,
): Record<string, FoilAttested<T>> {
  return Object.fromEntries(
    Object.entries(record(raw) ?? {}).map(([name, entry]) => [
      name,
      attested(entry, read),
    ]),
  );
}

/** `scene.json` relu ; `null` quand le fichier est absent ou illisible. */
export function parseFoilScene(raw: unknown): FoilScene | null {
  const file = record(raw);
  if (!file) return null;
  return {
    mesh: {
      uvRect: attested(record(file.mesh)?.uvRect, uvRect),
      size: attested(record(file.mesh)?.size, meshSize),
      face: attested(record(file.mesh)?.face, cardBasis),
    },
    pose: { rest: attested(record(file.pose)?.rest, cardBasis) },
    camera: {
      distance: attested(record(file.camera)?.distance, positive),
      fovDeg: attested(record(file.camera)?.fovDeg, fieldOfView),
    },
    propertyBlock: attestedByName(file.propertyBlock, blockValue),
    globals: attestedByName(file.globals, timeLaw),
    speedFactors: attestedByName(file.speedFactors, finite),
    motion: {
      tiltPhase: attested(record(file.motion)?.tiltPhase, tiltPhaseLaw),
      deviceRotation: attested(
        record(file.motion)?.deviceRotation,
        deviceRotationLaw,
      ),
    },
  };
}

/** Pose de la carte au repos ; `null` : non attestée, pose neutre du moteur. */
export function restPose(
  scene: FoilScene | null | undefined,
): CardBasis | null {
  return scene?.pose.rest.value ?? null;
}

/** Sens de la face en espace objet ; `undefined` : la convention du moteur. */
export function meshFace(
  scene: FoilScene | null | undefined,
): CardBasis | undefined {
  return scene?.mesh.face?.value ?? undefined;
}

/**
 * D'où la carte est vue. `null` quand la distance ou la taille du mesh manque :
 * l'une ne se lit que dans l'unité de l'autre.
 */
export function cardViewpoint(
  scene: FoilScene | null | undefined,
): CardViewpoint | null {
  const size = scene?.mesh.size.value;
  const eyeDistance = scene?.camera.distance.value;
  return size && eyeDistance ? { ...size, eyeDistance } : null;
}

/**
 * Valeur constante que la scène donne à cet uniforme (bloc de propriétés, sinon
 * facteur de vitesse) ; `null` : non attestée.
 */
export function propertyBlockValue(
  scene: FoilScene | null | undefined,
  uniform: string,
): number | number[] | null {
  return (
    scene?.propertyBlock[uniform]?.value ??
    scene?.speedFactors?.[uniform]?.value ??
    null
  );
}

/** Phase que le client tire de la rotation ; `null` : non attestée. */
export function tiltPhaseLawOf(
  scene: FoilScene | null | undefined,
): FoilTiltPhaseLaw | null {
  return scene?.motion?.tiltPhase.value ?? null;
}

/** Orientation par paliers du client ; `null` : non attestée. */
export function deviceRotationLawOf(
  scene: FoilScene | null | undefined,
): FoilDeviceRotationLaw | null {
  return scene?.motion?.deviceRotation.value ?? null;
}

/** Les globaux de temps dont la loi est attestée. */
export function timeGlobals(
  scene: FoilScene | null | undefined,
): { name: string; law: FoilTimeLaw }[] {
  return Object.entries(scene?.globals ?? {}).flatMap(([name, { value }]) =>
    value ? [{ name, law: value }] : [],
  );
}

/** Valeur d'un global de temps après `seconds` secondes d'affichage. */
export function foilTimeAt(law: FoilTimeLaw, seconds: number): number {
  return (seconds * law.speed) % law.wrap;
}

/**
 * Du quad unité aux UV du mesh : `(décalage u, décalage v, étendue u,
 * étendue v)`. L'identité quand la scène ne donne pas de rectangle.
 */
export function meshUvTransform(
  scene: FoilScene | null | undefined,
): [number, number, number, number] {
  const rect = scene?.mesh.uvRect.value;
  if (!rect) return [0, 0, 1, 1];
  return [rect.u0, rect.v0, rect.u1 - rect.u0, rect.v1 - rect.v0];
}
