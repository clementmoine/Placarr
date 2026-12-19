import { describe, expect, it } from "vitest";

import { searchEmbeddingShards } from "./embeddingShardSearch.client";

/** Pack 2D : une ligne par entrée, vecteurs déjà normés. */
function pack(packId: string, rows: [number, number][], keys: string[]) {
  return {
    meta: {
      packId,
      dim: 2,
      entries: keys.map((key, row) => ({ row, key })),
    },
    matrix: new Float32Array(rows.flat()),
    centroid: new Float32Array(rows[0]!),
  };
}

const opts = (limit: number, margin = 1000) => ({
  limit,
  maxDistance: 2000,
  margin,
  keyOf: (hit: { key: string }) => hit.key,
  toHit: (entry: { key: string }, distance: number, packId: string) => ({
    key: entry.key,
    distance,
    packId,
  }),
});

describe("searchEmbeddingShards", () => {
  it("rend les plus proches de tous les packs, un seul par clé", () => {
    const query = new Float32Array([1, 0]);
    const hits = searchEmbeddingShards(
      query,
      [
        pack(
          "a",
          [
            [1, 0],
            [0, 1],
          ],
          ["x", "y"],
        ),
        pack(
          "b",
          [
            [0.8, 0.6],
            [1, 0],
          ],
          ["z", "x"],
        ),
      ],
      opts(5),
    );
    expect(hits.map((h) => h.key)).toEqual(["x", "z", "y"]);
    expect(hits[0]!.distance).toBe(0);
  });

  it("écarte un pack dont le centroïde est loin, au-delà de la marge", () => {
    const query = new Float32Array([1, 0]);
    const hits = searchEmbeddingShards(
      query,
      [
        pack("a", [[1, 0]], ["x"]),
        pack("b", [[1, 0]], ["y"]),
        pack("c", [[1, 0]], ["z"]),
        pack("d", [[1, 0]], ["w"]),
        pack(
          "far",
          [
            [0, 1],
            [1, 0],
          ],
          ["far-face", "far-twin"],
        ),
      ],
      opts(10, 10),
    );
    expect(hits.some((h) => h.key.startsWith("far"))).toBe(false);
  });

  it("vide sans pack", () => {
    expect(
      searchEmbeddingShards(
        new Float32Array([1, 0]),
        [] as ReturnType<typeof pack>[],
        opts(5),
      ),
    ).toEqual([]);
  });
});
