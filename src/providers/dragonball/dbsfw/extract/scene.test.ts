import { describe, expect, it } from "vitest";

import {
  cardViewpoint,
  meshFace,
  parseFoilScene,
  restPose,
} from "@/core/render/foil/scene";
import type { MeshFace } from "@/lib/unity/meshFace";
import type { PrefabView } from "@/lib/unity/prefabView";

import { buildFusionWorldScene } from "./scene";

const FACE: MeshFace = {
  mesh: "Papier",
  basis: { tangent: [1, 0, 0], bitangent: [0, 1, 0], normal: [0, 0, -1] },
  size: { width: 1.2, height: 1.7 },
  uvRect: { u0: 0, u1: 1, v0: 0, v1: 1 },
};
const VIEW: PrefabView = {
  camera: {
    position: [0, 10, 0],
    rotation: [0, 0, 0, 1],
    scale: 1,
    fovDeg: 60,
  },
  face: { position: [0, 10, 6], rotation: [0, 0, 0, 1], scale: 3 },
  mesh: { fileId: 4, pathId: "77" },
};

describe("buildFusionWorldScene", () => {
  it("donne au moteur la pose et la distance en unités du mesh", () => {
    const scene = parseFoilScene(buildFusionWorldScene(VIEW, FACE));
    expect(restPose(scene)).toEqual(FACE.basis);
    expect(meshFace(scene)).toEqual(FACE.basis);
    expect(cardViewpoint(scene)).toEqual({
      width: 1.2,
      height: 1.7,
      eyeDistance: 2,
    });
    expect(scene?.camera.fovDeg.value).toBe(60);
    expect(scene?.camera.distance.source).toMatch(/bundle/);
  });

  it("laisse non trouvée une carte vue de biais, de dos ou sans échelle", () => {
    const distance = (face: Partial<PrefabView["face"]>) =>
      buildFusionWorldScene({ ...VIEW, face: { ...VIEW.face, ...face } }, FACE)
        .camera.distance;
    const none = { value: null, source: null };
    expect(distance({ position: [1, 10, 6] })).toEqual(none);
    expect(distance({ rotation: [0, 1, 0, 0] })).toEqual(none);
    expect(distance({ scale: null })).toEqual(none);
  });

  it("n'invente rien quand la vue ou le maillage n'est pas lu", () => {
    const scene = parseFoilScene(buildFusionWorldScene(null, null));
    expect(restPose(scene)).toBeNull();
    expect(cardViewpoint(scene)).toBeNull();
    expect(
      parseFoilScene(buildFusionWorldScene(VIEW, null))?.pose.rest.value,
    ).toBeNull();
  });
});
