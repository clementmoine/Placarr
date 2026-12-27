/**
 * Motif d'éclats de confettis, répétable, aux couleurs d'un motif du client :
 * chaque couleur dit au shader sous quel angle la paillette s'allume, d'où la
 * reprise de ses proportions exactes. Tirage fixe : même entrée, même image.
 */
import { confettiShard } from "@/core/render/confettiShard";
import { seededRandom } from "@/lib/shared/seededRandom";

import type { RawImage } from "./faceAlign";

const FLAKES = 9000;
const MIN_SIDE = 22;
const SIDE_SPREAD = 14;

export function squareFlakes(palette: RawImage, size = 1024): Uint8Array {
  const random = seededRandom(20261106);
  const pick = (max: number) => Math.floor(random() * max);
  const out = new Uint8Array(size * size * 3);
  const colors = palette.width * palette.height;
  for (let n = 0; n < FLAKES; n += 1) {
    const color = 3 * pick(colors);
    const width = MIN_SIDE + pick(SIDE_SPREAD);
    const height = MIN_SIDE + pick(SIDE_SPREAD);
    const left = pick(size);
    const top = pick(size);
    const shard = confettiShard(random, width, height);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const inside = shard.every(([ax, ay], i) => {
          const [bx, by] = shard[(i + 1) % shard.length]!;
          return (bx - ax) * (y - ay) - (by - ay) * (x - ax) >= 0;
        });
        if (!inside) continue;
        const o = 3 * (((top + y) % size) * size + ((left + x) % size));
        out[o] = palette.data[color]!;
        out[o + 1] = palette.data[color + 1]!;
        out[o + 2] = palette.data[color + 2]!;
      }
    }
  }
  return out;
}
