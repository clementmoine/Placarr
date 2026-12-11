/**
 * Repère de l'étiquette d'un modèle 3D, lu dans sa géométrie : les triangles
 * dont l'UV tombe dans la fenêtre de l'étiquette donnent sa normale (le côté
 * visible) et l'orientation de u et v sur la coque. Le seul fait déclaré par
 * modèle est le sens du haut de l'étiquette dans son atlas ; tout le reste
 * (rotation du modèle, miroir de l'UV) en découle, sans réglage à la main.
 */
import type { LabelCrop } from "./cartridgeLabelCrop";

type Vec3 = [number, number, number];

/** Géométrie d'un maillage, déjà dans le repère du modèle. */
export type LabelMesh = {
  positions: ArrayLike<number>;
  uvs: ArrayLike<number>;
  indices: ArrayLike<number>;
};

/** Sens du haut de l'étiquette dans l'atlas (image vue droite, v vers le bas). */
export type AtlasDirection = "up" | "down" | "left" | "right";

export type LabelFrame = {
  normal: Vec3;
  up: Vec3;
  right: Vec3;
  /** Variation d'UV pour un pas vers la droite / vers le bas de l'étiquette. */
  uvRight: [number, number];
  uvDown: [number, number];
};

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [
  a[0] + b[0] * k,
  a[1] + b[1] * k,
  a[2] + b[2] * k,
];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const normalize = (a: Vec3): Vec3 => {
  const length = Math.hypot(...a);
  return length ? [a[0] / length, a[1] / length, a[2] / length] : a;
};

const EDGE = 1e-3;

function inside(rect: LabelCrop, u: number, v: number) {
  return (
    u >= rect.left - EDGE &&
    u <= rect.left + rect.width + EDGE &&
    v >= rect.top - EDGE &&
    v <= rect.top + rect.height + EDGE
  );
}

/**
 * Un triangle porte l'étiquette si son centre UV tombe dans la fenêtre, ou
 * s'il la couvre (grande face plane dont l'autocollant n'est qu'une partie).
 */
function carriesLabel(
  rect: LabelCrop,
  uvs: ArrayLike<number>,
  i0: number,
  i1: number,
  i2: number,
) {
  const [u0, v0, u1, v1, u2, v2] = [
    uvs[i0 * 2],
    uvs[i0 * 2 + 1],
    uvs[i1 * 2],
    uvs[i1 * 2 + 1],
    uvs[i2 * 2],
    uvs[i2 * 2 + 1],
  ];
  if (inside(rect, (u0 + u1 + u2) / 3, (v0 + v1 + v2) / 3)) return true;
  const cu = rect.left + rect.width / 2;
  const cv = rect.top + rect.height / 2;
  const side = (au: number, av: number, bu: number, bv: number) =>
    (bu - au) * (cv - av) - (bv - av) * (cu - au);
  const s0 = side(u0, v0, u1, v1);
  const s1 = side(u1, v1, u2, v2);
  const s2 = side(u2, v2, u0, v0);
  return (s0 >= 0 && s1 >= 0 && s2 >= 0) || (s0 <= 0 && s1 <= 0 && s2 <= 0);
}

/**
 * Normale de la face de l'étiquette : le plus grand groupe de triangles
 * coplanaires. Une projection plane donne aussi des UV de la fenêtre aux
 * parois, et les deux faces d'une pastille fine partagent souvent la même
 * fenêtre : à aire voisine, la face la plus à l'extérieur du modèle l'emporte
 * (l'autre est cachée dans la coque).
 */
function labelFacing(
  faces: readonly { normal: Vec3; area: number; centroid: Vec3 }[],
  center?: Vec3,
): Vec3 {
  const origin =
    center ??
    (faces
      .reduce<Vec3>((sum, face) => add(sum, face.centroid), [0, 0, 0])
      .map((x) => x / faces.length) as Vec3);
  const groups: { normal: Vec3; area: number; offset: number }[] = [];
  for (const face of [...faces].sort((a, b) => b.area - a.area)) {
    let group = groups.find((item) => dot(item.normal, face.normal) > 0.9);
    if (!group) {
      group = { normal: face.normal, area: 0, offset: 0 };
      groups.push(group);
    }
    group.area += face.area;
    group.offset += face.area * dot(sub(face.centroid, origin), face.normal);
  }
  const largest = Math.max(...groups.map((group) => group.area));
  const [best] = groups
    .filter((group) => group.area >= largest * 0.9)
    .sort((a, b) => b.offset / b.area - a.offset / a.area);
  return best.normal;
}

/**
 * Repère de l'étiquette posée sur `rect` (fractions de l'atlas), ou `null`
 * si aucun triangle du maillage ne la porte.
 */
export function labelFrame(
  mesh: LabelMesh,
  rect: LabelCrop,
  top: AtlasDirection,
  /** Centre du modèle entier, pour départager deux faces de même aire. */
  center?: Vec3,
): LabelFrame | null {
  const { positions, uvs, indices } = mesh;
  const point = (i: number): Vec3 => [
    positions[i * 3],
    positions[i * 3 + 1],
    positions[i * 3 + 2],
  ];
  type Face = { normal: Vec3; area: number; centroid: Vec3; u: Vec3; v: Vec3 };
  const faces: Face[] = [];
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const [i0, i1, i2] = [indices[t], indices[t + 1], indices[t + 2]];
    if (!carriesLabel(rect, uvs, i0, i1, i2)) continue;
    const p0 = point(i0);
    const e1 = sub(point(i1), p0);
    const e2 = sub(point(i2), p0);
    const du1 = uvs[i1 * 2] - uvs[i0 * 2];
    const dv1 = uvs[i1 * 2 + 1] - uvs[i0 * 2 + 1];
    const du2 = uvs[i2 * 2] - uvs[i0 * 2];
    const dv2 = uvs[i2 * 2 + 1] - uvs[i0 * 2 + 1];
    const det = du1 * dv2 - du2 * dv1;
    const face = cross(e1, e2);
    const area = Math.hypot(...face);
    if (!area || Math.abs(det) < 1e-12) continue;
    // Directions de la position selon u et v sur ce triangle (le signe du
    // déterminant dit si l'UV est miroir).
    const sign = Math.sign(det);
    faces.push({
      normal: normalize(face),
      area,
      centroid: add(p0, add(e1, e2), 1 / 3),
      u: normalize(add(e1.map((x) => x * dv2 * sign) as Vec3, e2, -dv1 * sign)),
      v: normalize(add(e2.map((x) => x * du1 * sign) as Vec3, e1, -du2 * sign)),
    });
  }
  if (!faces.length) return null;
  const facing = labelFacing(faces, center);
  let normal: Vec3 = [0, 0, 0];
  let tangentU: Vec3 = [0, 0, 0];
  let tangentV: Vec3 = [0, 0, 0];
  for (const face of faces) {
    if (dot(face.normal, facing) < 0.9) continue;
    normal = add(normal, face.normal, face.area);
    tangentU = add(tangentU, face.u, face.area);
    tangentV = add(tangentV, face.v, face.area);
  }
  const n = normalize(normal);
  const towardTop: Record<AtlasDirection, Vec3> = {
    up: tangentV.map((x) => -x) as Vec3,
    down: tangentV,
    left: tangentU.map((x) => -x) as Vec3,
    right: tangentU,
  };
  const raw = towardTop[top];
  const up = normalize(add(raw, n, -dot(raw, n)));
  const right = cross(up, n);
  // Variation d'UV pour un vecteur du plan : base duale de (Tu, Tv).
  const uu = dot(tangentU, tangentU);
  const uv = dot(tangentU, tangentV);
  const vv = dot(tangentV, tangentV);
  const det = uu * vv - uv * uv;
  const uvOf = (w: Vec3): [number, number] => {
    const a = dot(w, tangentU);
    const b = dot(w, tangentV);
    return [(vv * a - uv * b) / det, (uu * b - uv * a) / det];
  };
  return {
    normal: n,
    up,
    right,
    uvRight: uvOf(right),
    uvDown: uvOf(up.map((x) => -x) as Vec3),
  };
}

/**
 * Transformation canvas (`setTransform`) qui pose le carré unité de
 * l'étiquette (x à droite, y vers le bas) sur sa fenêtre d'un atlas
 * `width` × `height`, dans le sens et le miroir que l'UV du modèle impose.
 */
export function labelAtlasTransform(
  frame: LabelFrame,
  rect: LabelCrop,
  width: number,
  height: number,
): [number, number, number, number, number, number] {
  const axis = ([du, dv]: [number, number]) =>
    Math.abs(du) >= Math.abs(dv)
      ? { u: true, sign: Math.sign(du) || 1 }
      : { u: false, sign: Math.sign(dv) || 1 };
  const x = axis(frame.uvRight);
  const y = axis(frame.uvDown);
  if (x.u === y.u) throw new Error("Label axes collapse onto one UV axis");
  const spanU = width * rect.width;
  const spanV = height * rect.height;
  // Un axe parcouru à rebours part du bord opposé de la fenêtre.
  const alongU = x.u ? x : y;
  const alongV = x.u ? y : x;
  const originU = width * rect.left + (alongU.sign < 0 ? spanU : 0);
  const originV = height * rect.top + (alongV.sign < 0 ? spanV : 0);
  return x.u
    ? [x.sign * spanU, 0, 0, y.sign * spanV, originU, originV]
    : [0, x.sign * spanV, y.sign * spanU, 0, originU, originV];
}

/**
 * Où court la hauteur de l'étiquette dans l'atlas UV : sur `u` ou sur `v`,
 * avec `coordonnée = origin + span × y` (y = 0 en haut de l'étiquette, 1 en
 * bas ; `span` négatif quand l'UV la parcourt à rebours). Le reflet d'une
 * finition se place ainsi sur l'étiquette, quelle que soit sa pose dans
 * l'atlas du modèle.
 */
export function labelVerticalInAtlas(
  frame: LabelFrame,
  rect: LabelCrop,
): { onU: boolean; origin: number; span: number } {
  const [a, , c, d, e, f] = labelAtlasTransform(frame, rect, 1, 1);
  // atlas = (a·x + c·y + e, b·x + d·y + f) : y vit sur v si a ≠ 0, sinon sur u.
  return a !== 0
    ? { onU: false, origin: f, span: d }
    : { onU: true, origin: e, span: c };
}
