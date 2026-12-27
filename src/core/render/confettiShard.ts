/** Part du côté qu'un coin peut perdre. */
const CUT = 0.35;

export type ShardPoint = readonly [x: number, y: number];

/**
 * Contour d'une paillette dans une boîte `width` × `height` : quatre coins
 * rentrés au hasard, donc un éclat irrégulier et convexe, jamais un carré net.
 */
export function confettiShard(
  random: () => number,
  width: number,
  height: number,
): ShardPoint[] {
  const cut = (side: number) => Math.round(random() * CUT * side);
  return [
    [cut(width), cut(height)],
    [width - cut(width), cut(height)],
    [width - cut(width), height - cut(height)],
    [cut(width), height - cut(height)],
  ];
}
