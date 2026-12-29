import { describe, expect, it } from "vitest";

import { createLenticularMotion, nearestFaceView } from "./motion";

const grid = { cols: 1, rows: 3 };

function run(
  motion: ReturnType<typeof createLenticularMotion>,
  from: number,
  ms: number,
) {
  let last = motion.step(from);
  for (let now = from + 16; now <= from + ms; now += 16)
    last = motion.step(now);
  return last;
}

describe("nearestFaceView", () => {
  it("vise une image de chaque axe qui en change, et laisse l'autre", () => {
    expect(nearestFaceView(grid, { x: 0.3, y: 0.4 })).toEqual({
      x: 0.3,
      y: 0.5,
    });
    expect(nearestFaceView({ cols: 2, rows: 2 }, { x: 0.3, y: 0.7 })).toEqual({
      x: 0,
      y: 1,
    });
  });
});

describe("createLenticularMotion", () => {
  it("suit la main sans saut", () => {
    const motion = createLenticularMotion(grid, { x: 0.5, y: 0 });
    motion.setTarget({ x: 0.5, y: 1 }, 0);
    let previous = 0;
    for (let now = 0; now <= 200; now += 16) {
      motion.setTarget({ x: 0.5, y: 1 }, now);
      const { view } = motion.step(now);
      expect(view.y).toBeGreaterThan(previous);
      expect(view.y - previous).toBeLessThan(0.35);
      previous = view.y;
    }
    expect(previous).toBeGreaterThan(0.9);
  });

  it("se pose sur l'image la plus proche quand la main s'arrête entre deux", () => {
    const motion = createLenticularMotion(grid, { x: 0.5, y: 0 });
    motion.setTarget({ x: 0.5, y: 0.3 }, 0);
    const { view, moving } = run(motion, 0, 1500);
    expect(view.y).toBe(0.5);
    expect(moving).toBe(false);
  });

  it("ne bouge plus pour un tremblement, et repart au vrai geste", () => {
    const motion = createLenticularMotion(grid, { x: 0.5, y: 0 });
    motion.setTarget({ x: 0.5, y: 0.26 }, 0);
    run(motion, 0, 1500);
    for (let now = 1500; now < 2500; now += 16) {
      motion.setTarget({ x: 0.5, y: now % 32 ? 0.24 : 0.27 }, now);
      expect(motion.step(now).view.y).toBe(0.5);
    }
    motion.setTarget({ x: 0.5, y: 1 }, 2500);
    motion.step(2500);
    expect(motion.step(2516).view.y).toBeGreaterThan(0.5);
  });

  it("va droit au but quand les animations sont réduites", () => {
    const motion = createLenticularMotion(
      grid,
      { x: 0.5, y: 0 },
      { reducedMotion: true },
    );
    motion.setTarget({ x: 0.5, y: 1 }, 0);
    expect(motion.step(0).view.y).toBe(1);
  });
});
