/**
 * Scène d'une carte Unity, en mathématiques pures (spike « écarts clients
 * Unity », docs/backlog/2026-12-16-foil-ecarts-clients-unity.md).
 *
 * Un client Unity dessine une carte comme n'importe quel mesh : des UV de
 * mesh, une matrice objet → monde, une caméra fixe, des uniformes posés par le
 * matériau puis par un `MaterialPropertyBlock`, et quelques globaux posés par
 * script. Ce module décrit ces entrées sous forme de données (`UnityCardScene`)
 * et en tire ce qu'un fragment extrait attend. Il ne connaît ni jeu ni finish.
 */

export type Vec3 = readonly [number, number, number];

export type UnityUvRect = { u0: number; v0: number; u1: number; v1: number };

/** Base monde de la face : tangente (u), bitangente (v), normale. */
export type UnityCardBasis = { tangent: Vec3; bitangent: Vec3; normal: Vec3 };

/** Un global de shader posé par script, et la loi qui le fait vivre. */
export type UnityGlobalDriver = {
  name: string;
  /** Temps cumulé `Σ dt × speed`, replié sur `wrap` secondes. */
  kind: "accumulatedTime";
  speed: number;
  wrap: number;
};

export type UnityCardScene = {
  /**
   * Rectangle des UV du mesh sur sa texture carrée. `null` : le mesh couvre
   * 0..1. Les fragments calculent leurs motifs dans ces UV, pas dans 0..1.
   */
  uvRect: UnityUvRect | null;
  /** Largeur / hauteur de la face. */
  aspect: number;
  /** Pose au repos, en axes monde. */
  rest: UnityCardBasis;
  /** Distance de la caméra, le long de la normale au repos, en hauteurs de carte. */
  cameraDistance: number;
  /**
   * Décalage du centre de la carte par rapport à l'axe optique, en hauteurs
   * de carte (vers la droite, vers le haut).
   */
  cameraOffset: readonly [number, number];
  /** Angle au bord du pointeur : la carte pivote, la lumière et la caméra non. */
  maxTiltDeg: number;
  /** Valeurs que le client pose par bloc de propriétés, par-dessus la fiche. */
  propertyBlock: {
    floats: Readonly<Record<string, number>>;
    vectors: Readonly<Record<string, readonly number[]>>;
  };
  globals: readonly UnityGlobalDriver[];
};

const dot = (a: Vec3, b: Vec3): number =>
  a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

function normalize(a: Vec3): Vec3 {
  const len = Math.hypot(a[0], a[1], a[2]);
  return len > 1e-9 ? scale(a, 1 / len) : a;
}

/**
 * Pointeur (±1 au bord, y vers le haut) → base monde de la carte inclinée.
 *
 * Même construction qu'un `Quaternion.LookRotation(cible, haut)` : la normale
 * vise la cible `(x, y, profondeur)`, la tangente reste perpendiculaire au
 * haut de référence. Le déport est borné en norme, comme un glisser borné en
 * rayon. Le côté sous le pointeur recule.
 */
export function cardBasisFromPointer(
  rest: UnityCardBasis,
  maxTiltDeg: number,
  x: number,
  y: number,
): UnityCardBasis {
  const radius = Math.hypot(x, y);
  const k = radius > 1 ? 1 / radius : 1;
  const reach = Math.tan((maxTiltDeg * Math.PI) / 180);
  const normal = normalize(
    add(
      rest.normal,
      add(
        scale(rest.tangent, x * k * reach),
        scale(rest.bitangent, y * k * reach),
      ),
    ),
  );
  let tangent = normalize(cross(rest.bitangent, normal));
  if (dot(tangent, rest.tangent) < 0) tangent = scale(tangent, -1);
  let bitangent = normalize(cross(normal, tangent));
  if (dot(bitangent, rest.bitangent) < 0) bitangent = scale(bitangent, -1);
  return { tangent, bitangent, normal };
}

/**
 * Colonnes de `unity_ObjectToWorld` (rotation seule) : l'objet porte la
 * tangente sur X, la bitangente sur Y, la normale sur Z.
 */
export function objectToWorldColumns(basis: UnityCardBasis): number[][] {
  return [
    [...basis.tangent, 0],
    [...basis.bitangent, 0],
    [...basis.normal, 0],
    [0, 0, 0, 1],
  ];
}

/** Colonnes de `unity_WorldToObject` : la transposée, la base étant orthonormée. */
export function worldToObjectColumns(basis: UnityCardBasis): number[][] {
  const { tangent: t, bitangent: b, normal: n } = basis;
  return [
    [t[0], b[0], n[0], 0],
    [t[1], b[1], n[1], 0],
    [t[2], b[2], n[2], 0],
    [0, 0, 0, 1],
  ];
}

/** Position monde de la caméra : fixe, sur la normale au repos. */
export function cameraPosition(scene: UnityCardScene): Vec3 {
  return add(
    scale(scene.rest.normal, scene.cameraDistance),
    add(
      scale(scene.rest.tangent, -scene.cameraOffset[0]),
      scale(scene.rest.bitangent, -scene.cameraOffset[1]),
    ),
  );
}

/** Rotation d'un vecteur par un quaternion `(x, y, z, w)`. */
function rotate(q: readonly number[], v: Vec3): Vec3 {
  const u: Vec3 = [q[0] ?? 0, q[1] ?? 0, q[2] ?? 0];
  const w = q[3] ?? 1;
  const t = scale(cross(u, v), 2);
  return add(v, add(scale(t, w), cross(u, t)));
}

/**
 * Pose d'une carte qui fait face à une caméra de cette rotation monde : la
 * tangente est la droite de la caméra, la bitangente son haut, la normale
 * l'opposé de son axe de visée.
 */
export function basisFacingCamera(rotation: readonly number[]): UnityCardBasis {
  return {
    tangent: rotate(rotation, [1, 0, 0]),
    bitangent: rotate(rotation, [0, 1, 0]),
    normal: rotate(rotation, [0, 0, -1]),
  };
}

/** Angles CSS (degrés) qui donnent à l'élément la même pose que le shader. */
export function cssAnglesFromPointer(
  maxTiltDeg: number,
  x: number,
  y: number,
): { rotateXDeg: number; rotateYDeg: number } {
  const radius = Math.hypot(x, y);
  const k = radius > 1 ? 1 / radius : 1;
  const reach = Math.tan((maxTiltDeg * Math.PI) / 180);
  const deg = (v: number) => (Math.atan(v * k * reach) * 180) / Math.PI;
  return { rotateXDeg: deg(y), rotateYDeg: deg(x) };
}

/**
 * Où poser une texture de carte recadrée dans sa texture carrée d'origine,
 * en pixels, origine en haut à gauche.
 */
export function squarePlacement(
  rect: UnityUvRect,
  cardWidth: number,
  cardHeight: number,
): { size: number; x: number; y: number; width: number; height: number } {
  const size = Math.round(cardHeight / (rect.v1 - rect.v0));
  return {
    size,
    x: Math.round(rect.u0 * size),
    y: Math.round((1 - rect.v1) * size),
    width: Math.round((rect.u1 - rect.u0) * size) || cardWidth,
    height: Math.round((rect.v1 - rect.v0) * size) || cardHeight,
  };
}

/** Temps cumulé d'un global, replié sur sa période. */
export function advanceGlobal(
  driver: UnityGlobalDriver,
  previous: number,
  deltaSeconds: number,
): number {
  const next = previous + Math.max(0, deltaSeconds) * driver.speed;
  return driver.wrap > 0 ? next % driver.wrap : next;
}

/**
 * Convention de varyings d'un fragment, lue dans ses déclarations.
 *
 * - `rows` : `TEXCOORD1..3 = (T.i, B.i, N.i, posMonde.i)`.
 * - `vectors` : `TEXCOORD1 = tangente`, `2 = normale`, `3 = bitangente`,
 *   `TEXCOORD4 = position monde`, `NORMAL0 = normale objet`.
 */
export function varyingPacking(fragmentSource: string): "rows" | "vectors" {
  return /\bin\s+highp\s+vec3\s+vs_NORMAL0\s*;/.test(fragmentSource) &&
    /\bvs_TEXCOORD4\b/.test(fragmentSource)
    ? "vectors"
    : "rows";
}

/** Uniformes déclarés par un fragment : nom → type GLSL. */
export function declaredUniforms(fragmentSource: string): Map<string, string> {
  const out = new Map<string, string>();
  const pattern = /uniform\s+(?:(?:lowp|mediump|highp)\s+)?(\w+)\s+(\w+)/g;
  for (const match of fragmentSource.matchAll(pattern)) {
    out.set(match[2]!, match[1]!);
  }
  return out;
}
