import { expect, it } from "vitest";

import { seededRandom } from "@/lib/shared/seededRandom";

import { confettiShard } from "./confettiShard";

it("dessine des éclats convexes, dans leur boîte et tous différents", () => {
  const random = seededRandom(1);
  const shards = Array.from({ length: 200 }, () =>
    confettiShard(random, 20, 24),
  );
  for (const shard of shards) {
    shard.forEach(([x, y], i) => {
      expect(x >= 0 && x <= 20 && y >= 0 && y <= 24).toBe(true);
      const [bx, by] = shard[(i + 1) % 4]!;
      const [cx, cy] = shard[(i + 2) % 4]!;
      expect((bx - x) * (cy - by) - (by - y) * (cx - bx)).toBeGreaterThan(0);
    });
  }
  expect(new Set(shards.map(String)).size).toBeGreaterThan(190);
});
