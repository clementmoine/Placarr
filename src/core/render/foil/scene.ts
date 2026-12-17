/**
 * Scène d'un client foil (ADR-053) : ce qu'un fragment extrait attend autour
 * de lui (mesh, pose, caméra, lumière, globaux), lu dans le client par
 * l'extraction du pack et rangé dans `data/<pack>/foil/scene.json`.
 *
 * Le pack attache la scène à ses matériaux (`FoilMaterial.scene`) ; le
 * renderer l'applique sans savoir de quel jeu elle vient. Sont branchés le
 * rectangle d'UV du mesh, la pose de la carte, le bloc de propriétés et les
 * globaux de shader ; les autres notions arrivent tranche par tranche.
 */

import type { UvRect } from "@/core/render/unity/cardCrop";

import type { CardBasis, Vec3 } from "./cardPose";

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
  };
  pose: {
    /**
     * Base monde de la carte au repos, dans le repère du client : celui de sa
     * lumière et de ses globaux. La carte pivote autour de cette pose.
     */
    rest: FoilAttested<CardBasis>;
  };
  /**
   * Valeurs que le client pose par bloc de propriétés sur toute carte, par nom
   * d'uniforme. Elles priment sur la fiche du matériau.
   */
  propertyBlock: Record<string, FoilAttested<number | number[]>>;
  /** Globaux de shader que le client pilote par le temps, par nom. */
  globals: Record<string, FoilAttested<FoilTimeLaw>>;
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

function blockValue(raw: unknown): number | number[] | null {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  return Array.isArray(raw) &&
    raw.length > 0 &&
    raw.every((n) => typeof n === "number" && Number.isFinite(n))
    ? (raw as number[])
    : null;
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
    mesh: { uvRect: attested(record(file.mesh)?.uvRect, uvRect) },
    pose: { rest: attested(record(file.pose)?.rest, cardBasis) },
    propertyBlock: attestedByName(file.propertyBlock, blockValue),
    globals: attestedByName(file.globals, timeLaw),
  };
}

/** Pose de la carte au repos ; `null` : non attestée, pose neutre du moteur. */
export function restPose(
  scene: FoilScene | null | undefined,
): CardBasis | null {
  return scene?.pose.rest.value ?? null;
}

/** Valeur du bloc de propriétés pour cet uniforme ; `null` : non attestée. */
export function propertyBlockValue(
  scene: FoilScene | null | undefined,
  uniform: string,
): number | number[] | null {
  return scene?.propertyBlock[uniform]?.value ?? null;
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
