import { describe, expect, it } from "vitest";

import {
  accelerationFromOrientation,
  deviceTurnSince,
  gravityFromOrientation,
  leanForFaceQuarterTurns,
  leanFromPointer,
  leanFromGravity,
  deviceCanProvideOrientationTilt,
  orientationNeedsPermission,
  smoothGravity,
  type GravityVector,
} from "./deviceTilt";

const FLAT: GravityVector = { x: 0, y: 0, z: -1 };

describe("gravityFromOrientation", () => {
  it("points straight down when the phone lies flat", () => {
    const gravity = gravityFromOrientation({ beta: 0, gamma: 0 })!;
    expect(gravity.x).toBeCloseTo(0, 6);
    expect(gravity.y).toBeCloseTo(0, 6);
    expect(gravity.z).toBeCloseTo(-1, 6);
  });

  it("swings sideways when the phone is rolled", () => {
    expect(gravityFromOrientation({ beta: 0, gamma: 90 })!.x).toBeCloseTo(
      -1,
      6,
    );
    expect(gravityFromOrientation({ beta: 0, gamma: -90 })!.x).toBeCloseTo(
      1,
      6,
    );
  });

  it("swings forward when the phone is stood up", () => {
    expect(gravityFromOrientation({ beta: 90, gamma: 0 })!.y).toBeCloseTo(
      -1,
      6,
    );
  });

  it("moves smoothly through the angle where Euler values degenerate", () => {
    // Held upright, `gamma` jumps the width of its range for a movement of a
    // degree. A direction has no such seam, so neighbouring readings must stay
    // neighbouring — otherwise the card snaps end to end in the hand.
    const a = gravityFromOrientation({ beta: 89, gamma: 0 })!;
    const b = gravityFromOrientation({ beta: 91, gamma: 180 })!;
    const distance = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
    expect(distance).toBeLessThan(0.1);
  });

  it("lets the roll fade out as the phone is stood upright", () => {
    // Held flat, rolling the phone swings the card sideways. Held vertical, the
    // same roll is a spin around the axis you are looking down, and must not:
    // dropping the `cos(beta)` term made the card lurch whenever the phone was
    // raised to read it.
    const flat = Math.abs(gravityFromOrientation({ beta: 0, gamma: 45 })!.x);
    const upright = Math.abs(
      gravityFromOrientation({ beta: 90, gamma: 45 })!.x,
    );
    expect(upright).toBeLessThan(flat / 10);
  });

  it("has nothing to say without a reading", () => {
    expect(gravityFromOrientation({ beta: null, gamma: 0 })).toBeNull();
    expect(gravityFromOrientation({ beta: 0, gamma: null })).toBeNull();
    expect(gravityFromOrientation({ beta: Number.NaN, gamma: 0 })).toBeNull();
  });
});

describe("smoothGravity", () => {
  it("takes the first reading whole, having nothing to blend with", () => {
    expect(smoothGravity(null, { x: 1, y: 2, z: 3 }, 0.1)).toEqual({
      x: 1,
      y: 2,
      z: 3,
    });
  });

  it("moves part of the way towards the new reading", () => {
    expect(smoothGravity(FLAT, { x: 1, y: 0, z: -1 }, 0.25).x).toBeCloseTo(
      0.25,
      6,
    );
  });

  it("refuses to overshoot however wild the weight", () => {
    // A weight above 1 would swing past the target and oscillate.
    expect(smoothGravity(FLAT, { x: 1, y: 0, z: -1 }, 5).x).toBeCloseTo(1, 6);
    expect(smoothGravity(FLAT, { x: 1, y: 0, z: -1 }, -5).x).toBeCloseTo(0, 6);
  });
});

describe("leanFromGravity", () => {
  it("rests flat and centred at the angle the phone was first held at", () => {
    // Nobody holds a phone at zero degrees. Without this the card would start
    // tipped over and never come back to rest.
    const held: GravityVector = { x: 0.3, y: -0.5, z: -0.8 };
    expect(leanFromGravity(held, held, 18)).toEqual({
      tiltX: -0,
      tiltY: 0,
      lightX: 50,
      lightY: 50,
    });
  });

  it("leans away from the raised edge, as a held card does", () => {
    const lean = leanFromGravity({ x: 0.5, y: 0, z: -0.8 }, FLAT, 18);
    expect(lean.tiltY).toBeCloseTo(13.5, 6);
    expect(lean.lightX).toBeCloseTo(87.5, 6);
  });

  it("pairs forward tilt with the opposite rotation, like the pointer does", () => {
    const lean = leanFromGravity({ x: 0, y: 0.5, z: -0.8 }, FLAT, 18);
    expect(lean.tiltX).toBeCloseTo(-13.5, 6);
    expect(lean.lightY).toBeCloseTo(87.5, 6);
  });

  it("never leans further than the maximum, however far the phone turns", () => {
    const lean = leanFromGravity({ x: 4, y: -4, z: 0 }, FLAT, 18);
    expect(Math.abs(lean.tiltY)).toBeLessThanOrEqual(18);
    expect(Math.abs(lean.tiltX)).toBeLessThanOrEqual(18);
    expect(lean.lightX).toBeGreaterThanOrEqual(0);
    expect(lean.lightX).toBeLessThanOrEqual(100);
  });
});

describe("orientationNeedsPermission", () => {
  it("spots the platform that hands the sensor over only when asked", () => {
    const ios = function () {} as unknown as Record<string, unknown>;
    ios.requestPermission = () => Promise.resolve("granted");
    expect(orientationNeedsPermission(ios)).toBe(true);
  });

  it("leaves every other browser to just listen", () => {
    expect(orientationNeedsPermission(function () {})).toBe(false);
    expect(orientationNeedsPermission(undefined)).toBe(false);
    expect(orientationNeedsPermission({ requestPermission: 1 })).toBe(false);
  });
});

describe("deviceCanProvideOrientationTilt", () => {
  it("rejects a desktop with no touch and a fine pointer", () => {
    expect(
      deviceCanProvideOrientationTilt({
        hasDeviceOrientationEvent: true,
        maxTouchPoints: 0,
        coarsePointer: false,
      }),
    ).toBe(false);
  });

  it("accepts a phone-shaped surface even when permission is gated", () => {
    expect(
      deviceCanProvideOrientationTilt({
        hasDeviceOrientationEvent: true,
        maxTouchPoints: 5,
        coarsePointer: false,
      }),
    ).toBe(true);
    expect(
      deviceCanProvideOrientationTilt({
        hasDeviceOrientationEvent: true,
        maxTouchPoints: 0,
        coarsePointer: true,
      }),
    ).toBe(true);
  });

  it("rejects when the orientation API is missing", () => {
    expect(
      deviceCanProvideOrientationTilt({
        hasDeviceOrientationEvent: false,
        maxTouchPoints: 5,
        coarsePointer: true,
      }),
    ).toBe(false);
  });
});

describe("leanFromPointer", () => {
  it("rests flat with the pointer at the centre", () => {
    expect(leanFromPointer(50, 50, 18)).toEqual({
      tiltX: -0,
      tiltY: 0,
      lightX: 50,
      lightY: 50,
    });
  });

  it("crosses the axes: sideways turns the card about its vertical one", () => {
    // A port once wired X to the up-down rotation and Y to the left-right one.
    // The card still moved, so it read as a magnetism that pushed on one axis
    // and pulled on the other rather than as an outright bug.
    const right = leanFromPointer(100, 50, 18);
    expect(right.tiltY).toBeCloseTo(18, 6);
    expect(right.tiltX).toBeCloseTo(0, 6);

    const bottom = leanFromPointer(50, 100, 18);
    expect(bottom.tiltX).toBeCloseTo(-18, 6);
    expect(bottom.tiltY).toBeCloseTo(0, 6);
  });

  it("leans away from the pointer, not into it", () => {
    expect(leanFromPointer(100, 50, 18).tiltY).toBeGreaterThan(0);
    expect(leanFromPointer(0, 50, 18).tiltY).toBeLessThan(0);
    expect(leanFromPointer(50, 0, 18).tiltX).toBeGreaterThan(0);
    expect(leanFromPointer(50, 100, 18).tiltX).toBeLessThan(0);
  });

  it("agrees with the phone about which way is which", () => {
    // Both inputs write the same properties; if they disagreed, picking a card
    // up mid-hover would flip it.
    const pointer = leanFromPointer(100, 50, 18);
    const phone = leanFromGravity({ x: 1, y: 0, z: 0 }, FLAT, 18);
    expect(Math.sign(pointer.tiltY)).toBe(Math.sign(phone.tiltY));
    expect(pointer.lightX).toBeCloseTo(phone.lightX, 6);
  });

  it("never leans past the maximum, however far outside the card", () => {
    expect(leanFromPointer(400, -400, 18).tiltY).toBeCloseTo(18, 6);
    expect(leanFromPointer(400, -400, 18).tiltX).toBeCloseTo(18, 6);
  });
});

describe("leanForFaceQuarterTurns", () => {
  it("is a no-op for upright faces", () => {
    const lean = leanFromPointer(100, 50, 18);
    expect(leanForFaceQuarterTurns(lean, 0)).toEqual(lean);
    expect(leanForFaceQuarterTurns(lean, null)).toEqual(lean);
  });

  it("maps screen-right to card-top after one quarter turn (BREAK)", () => {
    // Display rotate(+90°): card UV top sits at screen right. Pointer on the
    // right edge must tip toward UV top (lightY→0), not card-right (lightX→100).
    const right = leanForFaceQuarterTurns(leanFromPointer(100, 50, 18), 1);
    expect(right.lightX).toBeCloseTo(50, 6);
    expect(right.lightY).toBeCloseTo(0, 6);
    expect(right.tiltX).toBeCloseTo(18, 6);
    expect(right.tiltY).toBeCloseTo(0, 6);
  });

  it("maps screen-bottom to card-right after one quarter turn", () => {
    const bottom = leanForFaceQuarterTurns(leanFromPointer(50, 100, 18), 1);
    expect(bottom.lightX).toBeCloseTo(100, 6);
    expect(bottom.lightY).toBeCloseTo(50, 6);
    expect(bottom.tiltY).toBeCloseTo(18, 6);
    expect(bottom.tiltX).toBeCloseTo(0, 6);
  });

  it("two quarter turns flips both axes", () => {
    const right = leanForFaceQuarterTurns(leanFromPointer(100, 50, 18), 2);
    expect(right.lightX).toBeCloseTo(0, 6);
    expect(right.lightY).toBeCloseTo(50, 6);
  });
});

describe("accelerationFromOrientation", () => {
  it("lit la gravité comme un accéléromètre : x vers la droite de l'écran", () => {
    const right = accelerationFromOrientation({ beta: 0, gamma: 60 }, 0)!;
    expect(right.x).toBeCloseTo(Math.sin(Math.PI / 3));
    expect(right.z).toBeCloseTo(-0.5);
    const upright = accelerationFromOrientation({ beta: 90, gamma: 0 }, 0)!;
    expect(upright.x).toBeCloseTo(0);
    expect(upright.z).toBeCloseTo(0);
  });

  it("reste droite quand la page a pivoté avec l'appareil", () => {
    // Côté gauche en bas : la page tourne de 90°.
    const turned = { beta: 0, gamma: -90 };
    expect(accelerationFromOrientation(turned, 0)!.x).toBeCloseTo(-1);
    expect(accelerationFromOrientation(turned, 90)!.x).toBeCloseTo(0);
    expect(
      accelerationFromOrientation({ beta: 0, gamma: 90 }, 270)!.x,
    ).toBeCloseTo(0);
  });
});

describe("deviceTurnSince", () => {
  const held = { alpha: 30, beta: 70, gamma: 5 };

  it("est nulle sans mouvement", () => {
    const turn = deviceTurnSince(held, held, 0)!;
    expect(turn.tiltX).toBeCloseTo(0);
    expect(turn.tiltY).toBeCloseTo(0);
  });

  it("lit les deux axes au sens de CSS", () => {
    const flat = { alpha: 0, beta: 0, gamma: 0 };
    // Haut de l'appareil vers l'œil : rotateX négatif.
    const raised = deviceTurnSince(flat, { ...flat, beta: 20 }, 0)!;
    expect(raised.tiltX).toBeCloseTo(-20);
    expect(raised.tiltY).toBeCloseTo(0);
    // Bord droit qui recule : rotateY positif.
    const rolled = deviceTurnSince(flat, { ...flat, gamma: 20 }, 0)!;
    expect(rolled.tiltY).toBeCloseTo(20);
    expect(rolled.tiltX).toBeCloseTo(0);
  });

  it("suit un appareil tenu droit qu'on fait pivoter sur lui-même", () => {
    const upright = { alpha: 0, beta: 90, gamma: 0 };
    const turn = deviceTurnSince(upright, { ...upright, alpha: 15 }, 0)!;
    expect(Math.abs(turn.tiltY)).toBeCloseTo(15);
    expect(turn.tiltX).toBeCloseTo(0);
  });

  it("compte dans le repère de l'écran quand la page a pivoté", () => {
    const flat = { alpha: 0, beta: 0, gamma: 0 };
    const turn = deviceTurnSince(flat, { ...flat, gamma: 20 }, 90)!;
    expect(turn.tiltY).toBeCloseTo(0);
    expect(Math.abs(turn.tiltX)).toBeCloseTo(20);
  });
});
