import { describe, expect, it } from "vitest";

import { partitionVisualEmbeddingWork } from "./visualIndexReuse";

describe("partitionVisualEmbeddingWork", () => {
  it("re-encodes invalid matrix rows and keeps a complete matching vector", () => {
    const source = ["valid", "negative", "fractional", "truncated"].map(
      (id) => ({
        id,
        artRel: `${id}.jpg`,
        fp: "100-abc",
      }),
    );
    const prior = source.map((face, index) => ({
      ...face,
      row: [0, -1, 0.5, 1][index]!,
    }));
    const { reuse, todo } = partitionVisualEmbeddingWork(
      source,
      prior,
      Float32Array.of(1, 2, 3),
      2,
      (face) => face.id,
      (entry) => entry.id,
    );
    expect(reuse).toEqual([{ row: source[0], vec: Float32Array.of(1, 2) }]);
    expect(todo).toEqual(source.slice(1));
  });
});
