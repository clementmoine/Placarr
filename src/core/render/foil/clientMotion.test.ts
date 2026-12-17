import { describe, expect, it } from "vitest";

import {
  deviceRotationBucket,
  isSettled,
  smoothDamp,
  tiltPhase,
  type FoilDeviceRotationLaw,
} from "./clientMotion";

const LAW = { rest: [1, 0], perRadian: 0.75, smoothTime: 0.1 } as const;

describe("tiltPhase", () => {
  it("vaut la phase de repos quand la carte n'a pas tourné", () => {
    expect(tiltPhase(LAW, 0, 0)).toEqual([1, 0]);
  });

  it("suit l'angle en radians : Y sur la première composante, X sur la seconde", () => {
    const degrees = 180 / Math.PI;
    expect(tiltPhase(LAW, 0, degrees)[0]).toBeCloseTo(1.75);
    expect(tiltPhase(LAW, degrees, 0)[1]).toBeCloseTo(0.75);
    expect(tiltPhase(LAW, -degrees, 0)[1]).toBeCloseTo(-0.75);
  });
});

describe("deviceRotationBucket", () => {
  const law: FoilDeviceRotationLaw = {
    uprightLimit: 0.7,
    smoothTime: 0.5,
    buckets: [
      { min: null, max: -0.4, degrees: -90 },
      { min: -0.6, max: 0.6, degrees: 0 },
      { min: 0.4, max: null, degrees: 90 },
    ],
  };

  it("choisit le palier de la gravité latérale", () => {
    expect(deviceRotationBucket(law, { x: 0, z: 0 }, null)).toBe(1);
    expect(deviceRotationBucket(law, { x: 1, z: 0 }, null)).toBe(2);
    expect(deviceRotationBucket(law, { x: -1, z: 0 }, null)).toBe(0);
  });

  it("garde le palier en cours dans le chevauchement", () => {
    expect(deviceRotationBucket(law, { x: 0.5, z: 0 }, 1)).toBe(1);
    expect(deviceRotationBucket(law, { x: 0.5, z: 0 }, 2)).toBe(2);
    expect(deviceRotationBucket(law, { x: 0.61, z: 0 }, 1)).toBe(2);
    expect(deviceRotationBucket(law, { x: 0.39, z: 0 }, 2)).toBe(1);
  });

  it("se fige quand l'appareil est à plat", () => {
    expect(deviceRotationBucket(law, { x: 0, z: -0.9 }, 2)).toBe(2);
    expect(deviceRotationBucket(law, { x: 0, z: 0.9 }, null)).toBeNull();
  });
});

describe("smoothDamp", () => {
  it("rejoint la cible sans la dépasser", () => {
    let state = { value: 0, velocity: 0 };
    let previous = 0;
    for (let i = 0; i < 60; i++) {
      state = smoothDamp(state, 1, 0.1, 1 / 60);
      expect(state.value).toBeGreaterThanOrEqual(previous);
      expect(state.value).toBeLessThanOrEqual(1);
      previous = state.value;
    }
    expect(isSettled(state, 1)).toBe(true);
  });

  it("parcourt environ 59 % du chemin en une durée de lissage", () => {
    let state = { value: 0, velocity: 0 };
    for (let i = 0; i < 100; i++) state = smoothDamp(state, 1, 0.1, 0.001);
    expect(state.value).toBeCloseTo(1 - 3 * Math.exp(-2), 1);
  });

  it("ne bouge pas sans temps écoulé", () => {
    const state = { value: 0.2, velocity: 3 };
    expect(smoothDamp(state, 1, 0.1, 0)).toEqual(state);
  });
});
