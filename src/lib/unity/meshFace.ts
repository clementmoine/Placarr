/**
 * La face d'une carte lue dans son `Mesh` Unity : sens en espace objet, taille
 * et étendue des UV. Ne vaut que pour une face plane aux UV droits ; tout
 * autre maillage rend `null` plutôt qu'une approximation.
 */

import type { CardBasis, Vec3 } from "@/core/render/foil/cardPose";
import type { UvRect } from "@/core/render/unity/cardCrop";
import type { UnityTypeTree } from "@/lib/unity/loadUnityFs";

export type MeshFace = {
  mesh: string;
  /** Tangente (u croissant), bitangente (v croissant) et normale, espace objet. */
  basis: CardBasis;
  size: { width: number; height: number };
  uvRect: UvRect;
};

type Channel = {
  stream?: number;
  offset?: number;
  format?: number;
  dimension?: number;
};

/** Rangs de `VertexAttribute` dans `m_Channels`. */
const POSITION = 0;
const NORMAL = 1;
const TEXCOORD0 = 4;
/** `VertexAttributeFormat.Float32`. */
const FLOAT32 = 0;
/** Octets par composante, par `VertexAttributeFormat`. */
const FORMAT_BYTES = [4, 2, 1, 1, 2, 2, 1, 1, 2, 2, 4, 4];
/** Chaque flux de sommets commence sur un multiple de seize octets. */
const STREAM_ALIGN = 16;
const TOLERANCE = 1e-3;

function bytesOf(raw: unknown): DataView | null {
  const bytes =
    raw instanceof Uint8Array
      ? raw
      : Array.isArray(raw)
        ? Uint8Array.from(raw as number[])
        : null;
  return (
    bytes && new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  );
}

/** Lecteur d'un attribut en flottants, `null` s'il est absent ou compressé. */
function attributeReader(tree: UnityTypeTree, channel: number) {
  const data = tree.m_VertexData as
    | { m_VertexCount?: number; m_Channels?: Channel[]; m_DataSize?: unknown }
    | undefined;
  const channels = data?.m_Channels ?? [];
  const wanted = channels[channel];
  const view = bytesOf(data?.m_DataSize);
  const count = Number(data?.m_VertexCount ?? 0);
  if (!wanted?.dimension || wanted.format !== FLOAT32 || !view || !count) {
    return null;
  }
  const strideOf = (stream: number) =>
    channels
      .filter((c) => c.dimension && (c.stream ?? 0) === stream)
      .reduce(
        (end, c) =>
          Math.max(
            end,
            (c.offset ?? 0) +
              (FORMAT_BYTES[c.format ?? 0] ?? 4) * (c.dimension! & 0xf),
          ),
        0,
      );
  const stream = wanted.stream ?? 0;
  let start = 0;
  for (let i = 0; i < stream; i++) {
    start += strideOf(i) * count;
    start = Math.ceil(start / STREAM_ALIGN) * STREAM_ALIGN;
  }
  const stride = strideOf(stream);
  if (start + stride * count > view.byteLength) return null;
  return (vertex: number, component: number) =>
    view.getFloat32(
      start + vertex * stride + (wanted.offset ?? 0) + component * 4,
      true,
    );
}

/** Droite `coord = a × axe + b`, et son plus grand écart. */
function fit(axis: readonly number[], coord: readonly number[]) {
  const n = axis.length;
  const meanX = axis.reduce((sum, x) => sum + x, 0) / n;
  const meanY = coord.reduce((sum, y) => sum + y, 0) / n;
  const variance = axis.reduce((sum, x) => sum + (x - meanX) ** 2, 0);
  if (variance < 1e-12) return null;
  const a =
    axis.reduce((sum, x, i) => sum + (x - meanX) * (coord[i]! - meanY), 0) /
    variance;
  const b = meanY - a * meanX;
  const residual = Math.max(
    ...axis.map((x, i) => Math.abs(a * x + b - coord[i]!)),
  );
  return { a, b, residual };
}

const unit = (axis: number, sign: number): Vec3 =>
  [0, 1, 2].map((i) => (i === axis ? sign : 0)) as unknown as Vec3;

/** L'axe objet que suit une coordonnée d'UV, avec son sens et ses bornes. */
function uvAxis(positions: readonly number[][], coord: readonly number[]) {
  for (const axis of [0, 1, 2]) {
    const along = positions.map((p) => p[axis]!);
    const line = fit(along, coord);
    if (!line || line.residual > TOLERANCE || Math.abs(line.a) < TOLERANCE) {
      continue;
    }
    const low = Math.min(...along);
    const high = Math.max(...along);
    const ends = [line.a * low + line.b, line.a * high + line.b];
    return {
      direction: unit(axis, Math.sign(line.a)),
      length: high - low,
      from: Math.min(...ends),
      to: Math.max(...ends),
    };
  }
  return null;
}

export function meshFaceFromTree(tree: UnityTypeTree): MeshFace | null {
  const position = attributeReader(tree, POSITION);
  const normalAt = attributeReader(tree, NORMAL);
  const uv = attributeReader(tree, TEXCOORD0);
  if (!position || !normalAt || !uv) return null;
  const count = Number(
    (tree.m_VertexData as { m_VertexCount?: number }).m_VertexCount,
  );
  const vertices = Array.from({ length: count }, (_, i) => i);
  const normals = vertices.map((i) => [0, 1, 2].map((c) => normalAt(i, c)));
  const first = normals[0]!;
  const axis = first.findIndex((c) => Math.abs(Math.abs(c) - 1) < TOLERANCE);
  const plane = normals.every((n) =>
    n.every((c, i) => Math.abs(c - first[i]!) < TOLERANCE),
  );
  if (axis < 0 || !plane) return null;
  const positions = vertices.map((i) => [0, 1, 2].map((c) => position(i, c)));
  const u = uvAxis(
    positions,
    vertices.map((i) => uv(i, 0)),
  );
  const v = uvAxis(
    positions,
    vertices.map((i) => uv(i, 1)),
  );
  if (!u || !v) return null;
  return {
    mesh: String(tree.m_Name ?? ""),
    basis: {
      tangent: u.direction,
      bitangent: v.direction,
      normal: unit(axis, Math.sign(first[axis]!)),
    },
    size: { width: u.length, height: v.length },
    uvRect: { u0: u.from, u1: u.to, v0: v.from, v1: v.to },
  };
}
