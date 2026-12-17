import { describe, expect, it } from "vitest";

import {
  deviceRotationLawOf,
  parseFoilScene,
  tiltPhaseLawOf,
} from "@/core/render/foil/scene";

import { buildLorcanaScene } from "./scene";

const CLIENT: Record<string, Record<string, number>> = {
  "Lorcana.CardFX.DeviceTilt": {
    TILT_ANIMATION_SPEED: 3,
    GYRO_ROTATION_SPEED: 0.5,
    SMOOTH_TIME: 0.2,
  },
  "Lorcana.CardFX.RotationProvider": { UPRIGHT_THRESHOLD: 0.8 },
};

describe("buildLorcanaScene", () => {
  it("suit les constantes du client installé, relues par le moteur", () => {
    const written = JSON.parse(
      JSON.stringify(buildLorcanaScene((type) => CLIENT[type] ?? null)),
    );
    const scene = parseFoilScene(written);
    expect(tiltPhaseLawOf(scene)).toEqual({
      rest: [1, 0],
      perRadian: 1.5,
      smoothTime: 0.2,
    });
    const rotation = deviceRotationLawOf(scene)!;
    expect(rotation.uprightLimit).toBe(0.8);
    expect(rotation.buckets.map(({ degrees }) => degrees)).toEqual([
      -90, 0, 90,
    ]);
    expect(rotation.buckets[0]).toEqual({ min: null, max: -0.4, degrees: -90 });
  });

  it("n'écrit aucune loi quand une constante manque", () => {
    const scene = parseFoilScene(
      buildLorcanaScene((type) =>
        type.endsWith("DeviceTilt") ? { TILT_ANIMATION_SPEED: 1.5 } : null,
      ),
    );
    expect(tiltPhaseLawOf(scene)).toBeNull();
    expect(deviceRotationLawOf(scene)).toBeNull();
  });
});
