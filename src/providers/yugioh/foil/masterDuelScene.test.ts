import { describe, expect, it } from "vitest";

import { buildMasterDuelScene, type ClientLight } from "./masterDuelScene";

const light = (over: Partial<ClientLight>): ClientLight => ({
  name: "KeyLight",
  parent: "GlobalFieldLight",
  directional: true,
  color: [1, 0.5, 0.25, 1],
  intensity: 1,
  rotation: [0, 0, 0, 1],
  ...over,
});

describe("scène de Master Duel", () => {
  it("prend la directionnelle la plus forte du terrain", () => {
    const { propertyBlock } = buildMasterDuelScene(
      [
        light({ name: "FillLight", intensity: 0.7 }),
        light({ intensity: 2 }),
        light({ name: "Lampe", intensity: 9, directional: false }),
        light({ name: "Menu", intensity: 9, parent: "Autre" }),
      ],
      "jeu.unity3d",
    );
    // La lumière va vers +Z : l'uniforme montre d'où elle vient.
    expect(propertyBlock._MainLightPosition?.value).toEqual([0, 0, -1, 0]);
    expect(propertyBlock._MainLightColor).toEqual({
      value: [2, 1, 0.5, 1],
      source: "jeu.unity3d / GlobalFieldLight/KeyLight, Light",
    });
  });

  it("laisse vide ce que le client n'atteste pas", () => {
    const scene = buildMasterDuelScene([], "jeu.unity3d");
    expect(scene.propertyBlock).toEqual({});
    expect(scene.pose.rest.value).toBeNull();
    expect(scene.camera.distance.value).toBeNull();
  });
});
