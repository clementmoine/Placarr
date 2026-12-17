import { describe, expect, it } from "vitest";

import { foilScrollModeForInteraction, tiltFromLight } from "./leanPolicy";

describe("tiltFromLight", () => {
  it("garde le repère du pointeur : droite → +x, bas de carte → +y", () => {
    expect(tiltFromLight(50, 50)).toEqual([0, 0]);
    expect(tiltFromLight(100, 50)).toEqual([1, 0]);
    expect(tiltFromLight(50, 100)).toEqual([0, 1]);
    expect(tiltFromLight(0, 0)).toEqual([-1, -1]);
  });
});

describe("foilScrollModeForInteraction", () => {
  it("keeps the _Time clock on for single-frag Live materials under the pointer", () => {
    expect(
      foilScrollModeForInteraction({
        isDriven: true,
        followsTilt: false,
      }),
    ).toBe("time");
    expect(
      foilScrollModeForInteraction({
        isDriven: false,
        followsTilt: false,
      }),
    ).toBe("time");
  });

  it("swaps dual-frag to tilt while driven", () => {
    expect(
      foilScrollModeForInteraction({
        isDriven: true,
        followsTilt: true,
      }),
    ).toBe("tilt");
    expect(
      foilScrollModeForInteraction({
        isDriven: false,
        followsTilt: true,
      }),
    ).toBe("time");
  });

  it("prefers tilt when reduced motion and idle", () => {
    expect(
      foilScrollModeForInteraction({
        isDriven: false,
        followsTilt: false,
        prefersReducedMotion: true,
      }),
    ).toBe("tilt");
  });
});
