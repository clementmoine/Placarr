import { describe, expect, it } from "vitest";

import { meshFaceFromTree } from "./meshFace";

type Vertex = { p: number[]; n: number[]; uv: number[] };

/** Maillage à un flux : position, normale, tangente (ignorée), UV. */
function meshTree(vertices: Vertex[], uvFormat = 0) {
  const data = new Float32Array(
    vertices.flatMap(({ p, n, uv }) => [...p, ...n, 1, 0, 0, -1, ...uv]),
  );
  const channel = (offset: number, dimension: number, format = 0) => ({
    stream: 0,
    offset,
    format,
    dimension,
  });
  return {
    m_Name: "Face",
    m_VertexData: {
      m_VertexCount: vertices.length,
      m_Channels: [
        channel(0, 3),
        channel(12, 3),
        channel(24, 4),
        channel(0, 0),
        channel(40, 2, uvFormat),
      ],
      m_DataSize: new Uint8Array(data.buffer),
    },
  };
}

const corners = (n: number[], at: (u: number, v: number) => number[]) =>
  [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ].map(([u, v]) => ({ p: at(u!, v!), n, uv: [u!, v!] }));

describe("meshFaceFromTree", () => {
  it("lit le sens, la taille et les UV d'une face tournée vers -Z", () => {
    const face = meshFaceFromTree(
      meshTree(corners([0, 0, -1], (u, v) => [u * 2 - 1, v * 3, 0])),
    );
    expect(face).toEqual({
      mesh: "Face",
      basis: { tangent: [1, 0, 0], bitangent: [0, 1, 0], normal: [0, 0, -1] },
      size: { width: 2, height: 3 },
      uvRect: { u0: 0, u1: 1, v0: 0, v1: 1 },
    });
  });

  it("suit les UV quand la carte est couchée ou retournée", () => {
    const face = meshFaceFromTree(
      meshTree(corners([0, 1, 0], (u, v) => [-u, 0, v])),
    );
    expect(face?.basis).toEqual({
      tangent: [-1, 0, 0],
      bitangent: [0, 0, 1],
      normal: [0, 1, 0],
    });
  });

  it("refuse une face non plane, des UV tordus ou compressés", () => {
    const flat = corners([0, 0, -1], (u, v) => [u, v, 0]);
    const bent = flat.map((vertex, i) =>
      i === 3 ? { ...vertex, n: [1, 0, 0] } : vertex,
    );
    const skewed = flat.map((vertex, i) =>
      i === 3 ? { ...vertex, uv: [0.5, 1] } : vertex,
    );
    expect(meshFaceFromTree(meshTree(bent))).toBeNull();
    expect(meshFaceFromTree(meshTree(skewed))).toBeNull();
    expect(meshFaceFromTree(meshTree(flat, 1))).toBeNull();
    expect(meshFaceFromTree({ m_Name: "Vide" })).toBeNull();
  });
});
