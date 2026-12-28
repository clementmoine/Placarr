/**
 * Pose d'une carte dans le monde d'un client Unity, en mathématiques pures.
 *
 * Dans un client la lumière et la caméra sont fixes et la carte pivote : ses
 * vecteurs monde (tangente, bitangente, normale) et ses matrices objet ↔ monde
 * suivent la même rotation. Ce module tire ces entrées d'une pose de repos
 * (`FoilScene.pose`, ADR-053) et d'une inclinaison. Il ne connaît ni jeu ni
 * finish.
 */

export type Vec3 = readonly [number, number, number];

/** Base monde de la face : tangente (u), bitangente (v), normale. */
export type CardBasis = { tangent: Vec3; bitangent: Vec3; normal: Vec3 };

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
 * La base de repos, penchée : la normale vise `normale + tangente × vers la
 * tangente + bitangente × vers la bitangente` (des tangentes d'angle).
 *
 * Même construction qu'un `Quaternion.LookRotation(cible, haut)` d'Unity : la
 * tangente reste perpendiculaire au haut de repos. Le côté vers lequel la
 * normale penche recule.
 */
export function tiltedBasis(
  rest: CardBasis,
  towardTangent: number,
  towardBitangent: number,
): CardBasis {
  const normal = normalize(
    add(
      rest.normal,
      add(
        scale(rest.tangent, towardTangent),
        scale(rest.bitangent, towardBitangent),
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
 * Face d'un mesh dont la scène ne dit pas le sens : largeur sur X, hauteur sur
 * Y, normale sur +Z.
 */
const DEFAULT_FACE: CardBasis = {
  tangent: [1, 0, 0],
  bitangent: [0, 1, 0],
  normal: [0, 0, 1],
};

/**
 * Colonnes de `unity_ObjectToWorld` (rotation seule) : celle qui amène la face
 * du mesh, en espace objet, sur sa base monde.
 */
export function objectToWorldColumns(
  basis: CardBasis,
  face: CardBasis = DEFAULT_FACE,
): number[][] {
  const column = (axis: 0 | 1 | 2) => [
    ...add(
      scale(basis.tangent, face.tangent[axis]),
      add(
        scale(basis.bitangent, face.bitangent[axis]),
        scale(basis.normal, face.normal[axis]),
      ),
    ),
    0,
  ];
  return [column(0), column(1), column(2), [0, 0, 0, 1]];
}

/** Colonnes de `unity_WorldToObject` : la transposée, la base étant orthonormée. */
export function worldToObjectColumns(
  basis: CardBasis,
  face: CardBasis = DEFAULT_FACE,
): number[][] {
  const columns = objectToWorldColumns(basis, face);
  return [0, 1, 2, 3].map((row) => columns.map((column) => column[row]!));
}

/** Rotation d'un vecteur par un quaternion `(x, y, z, w)`. */
export function rotateVector(q: readonly number[], v: Vec3): Vec3 {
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
export function basisFacingCamera(rotation: readonly number[]): CardBasis {
  return {
    tangent: rotateVector(rotation, [1, 0, 0]),
    bitangent: rotateVector(rotation, [0, 1, 0]),
    normal: rotateVector(rotation, [0, 0, -1]),
  };
}

/**
 * Convention de varyings d'un fragment, lue dans ses déclarations.
 *
 * - `rows` : `TEXCOORD1..3 = (T.i, B.i, N.i, posMonde.i)`.
 * - `vectors` : `TEXCOORD1 = tangente`, `2 = normale`, `3 = bitangente`,
 *   `TEXCOORD4 = position monde`, `NORMAL0 = normale objet`.
 * - `graph` : Shader Graph d'URP éclairé, `INTERP0 = tangente et son signe`,
 *   `INTERP1 = UV`, `INTERP2 = position monde`, `INTERP3 = normale`.
 */
export function varyingPacking(
  fragmentSource: string,
): "rows" | "vectors" | "graph" {
  if (/\bin\s+highp\s+vec3\s+vs_INTERP3\s*;/.test(fragmentSource)) {
    return "graph";
  }
  return /\bin\s+highp\s+vec3\s+vs_NORMAL0\s*;/.test(fragmentSource) &&
    /\bvs_TEXCOORD4\b/.test(fragmentSource)
    ? "vectors"
    : "rows";
}

/**
 * Pose neutre du moteur, pour un pack qui n'a pas encore déclaré la sienne :
 * carte à plat, face vers +Y, haut de la carte vers +Z. Ce n'est la pose
 * d'aucun client ; elle reste tant que la scène du pack n'est pas branchée
 * (ADR-053).
 */
const NEUTRAL_REST: CardBasis = {
  tangent: [1, 0, 0],
  bitangent: [0, 0, 1],
  normal: [0, 1, 0],
};

const IDENTITY: number[][] = [
  [1, 0, 0, 0],
  [0, 1, 0, 0],
  [0, 0, 1, 0],
  [0, 0, 0, 1],
];

/**
 * Inclinaison de la pose neutre, telle que le moteur la calculait avant les
 * poses déclarées : la tangente reste dans le plan de la tangente de repos et
 * de la normale, et la normale penche vers le haut de la carte quand le
 * pointeur descend.
 */
function neutralTiltedBasis(leanX: number, leanY: number): CardBasis {
  const normal = normalize([leanX, 1, leanY]);
  const along: Vec3 = [
    1 - normal[0] * normal[0],
    -normal[0] * normal[1],
    -normal[0] * normal[2],
  ];
  const tangent =
    Math.hypot(along[0], along[1], along[2]) > 1e-4
      ? normalize(along)
      : normalize(cross([0, 0, 1], normal));
  return { tangent, bitangent: cross(tangent, normal), normal };
}

/**
 * Œil de la pose neutre, dans le repère de la carte au repos : le long de sa
 * normale et de sa bitangente. Réglé à l'œil, attesté par aucun client.
 */
const NEUTRAL_EYE = { alongNormal: 1.7, alongBitangent: 1.3 } as const;

/** Taille de la face et distance de l'œil, dans une même unité. */
export type CardViewpoint = {
  width: number;
  height: number;
  eyeDistance: number;
};

/**
 * Taille et distance neutres, réglées ensemble à l'œil : ce que prend un pack
 * dont la scène n'atteste pas les siennes.
 */
const NEUTRAL_VIEWPOINT: CardViewpoint = {
  width: 0.24 * 0.7187859711391763,
  height: 0.24,
  eyeDistance: Math.hypot(NEUTRAL_EYE.alongNormal, NEUTRAL_EYE.alongBitangent),
};

/**
 * Colonnes de `unity_MatrixV` : une caméra en `eye` qui vise la carte, `up`
 * vers le haut. Comme Unity, l'axe de visée est le -Z de la vue.
 */
export function viewColumns(eye: Vec3, up: Vec3): number[][] {
  const forward = normalize(scale(eye, -1));
  const right = normalize(cross(up, forward));
  const rows = [right, cross(forward, right), scale(forward, -1)];
  return [
    ...([0, 1, 2] as const).map((axis) => [...rows.map((row) => row[axis]), 0]),
    [...rows.map((row) => -dot(row, eye)), 1],
  ];
}

/** Ce qu'un fragment attend de la pose de la carte, pour une image. */
export type CardFrame = {
  basis: CardBasis;
  /** Colonnes de `unity_ObjectToWorld` et de `unity_WorldToObject`. */
  objectToWorld: number[][];
  worldToObject: number[][];
  /** Normale de la face en espace objet. */
  objectNormal: Vec3;
  /** Position monde de la caméra : fixe, elle ne suit pas l'inclinaison. */
  camera: Vec3;
  /** Colonnes de `unity_MatrixV` pour cette caméra. */
  view: number[][];
  /** Largeur et hauteur de la face, dans l'unité de la caméra. */
  size: readonly [number, number];
};

/**
 * La carte pour une inclinaison donnée.
 *
 * `tiltX`, `tiltY` : ±1 au bord, x vers la droite, y vers le bas (repère du
 * pointeur) ; `maxTiltDeg` : angle au bord. Le côté sous le pointeur recule.
 *
 * `rest` est la pose déclarée par la scène du matériau. `null` : pose neutre
 * du moteur, sans espace objet (matrices à l'identité). `viewpoint` est la
 * taille et la distance que la même scène atteste ; `null` : les neutres.
 * `face` est le sens de la face dans l'espace objet de son mesh.
 */
export function cardFrame(
  rest: CardBasis | null,
  viewpoint: CardViewpoint | null,
  tiltX: number,
  tiltY: number,
  maxTiltDeg: number,
  face: CardBasis = DEFAULT_FACE,
): CardFrame {
  const reach = Math.tan((maxTiltDeg * Math.PI) / 180);
  if (!rest) {
    const basis = neutralTiltedBasis(tiltX * reach, tiltY * reach);
    const camera = add(
      scale(NEUTRAL_REST.normal, NEUTRAL_EYE.alongNormal),
      scale(NEUTRAL_REST.bitangent, NEUTRAL_EYE.alongBitangent),
    );
    return {
      basis,
      objectToWorld: IDENTITY,
      worldToObject: IDENTITY,
      objectNormal: basis.normal,
      camera,
      view: viewColumns(camera, NEUTRAL_REST.bitangent),
      size: [NEUTRAL_VIEWPOINT.width, NEUTRAL_VIEWPOINT.height],
    };
  }
  const { width, height, eyeDistance } = viewpoint ?? NEUTRAL_VIEWPOINT;
  const basis = tiltedBasis(rest, tiltX * reach, -tiltY * reach);
  // La carte fait face à sa caméra : l'œil est sur sa normale de repos.
  const camera = scale(rest.normal, eyeDistance);
  return {
    basis,
    objectToWorld: objectToWorldColumns(basis, face),
    worldToObject: worldToObjectColumns(basis, face),
    objectNormal: face.normal,
    camera,
    view: viewColumns(camera, rest.bitangent),
    size: [width, height],
  };
}
