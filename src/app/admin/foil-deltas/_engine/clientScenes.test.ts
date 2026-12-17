import { describe, expect, it } from "vitest";

import { POKEMON_EFFECT_PACK_ID } from "@/effects/pokemon";
import { POKEMON_CLIENT_CARD_VIEW } from "@/effects/pokemon/clientView";
import type { CardContext } from "@/lib/unity/serializedInstances";

import {
  clientSceneRecipe,
  declaredViewIndex,
  restBasis,
  sceneFromDump,
  type SceneDump,
} from "./clientScenes";

describe("restBasis", () => {
  it("tourne la face vers sa lumière, u à droite et v en haut", () => {
    const basis = restBasis([0, 0, -1, 0]);
    expect(basis.normal).toEqual([0, 0, -1]);
    expect(basis.tangent[0]).toBeCloseTo(1);
    expect(basis.bitangent[1]).toBeCloseTo(1);
  });

  it("garde une base orthonormée pour une carte à plat", () => {
    const { tangent, bitangent, normal } = restBasis([0, 1, 0, 0]);
    const dot = (a: readonly number[], b: readonly number[]) =>
      a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
    expect(dot(tangent, normal)).toBeCloseTo(0);
    expect(dot(bitangent, normal)).toBeCloseTo(0);
    expect(dot(tangent, bitangent)).toBeCloseTo(0);
  });
});

describe("sceneFromDump", () => {
  const recipe = clientSceneRecipe(POKEMON_EFFECT_PACK_ID)!;
  const dump: SceneDump = {
    uvRect: null,
    aspect: 0.72,
    faceHeight: 8.9,
    cardHeight: 8.8,
    managed: "read",
    block: [],
    globals: [],
    tilt: null,
    overrides: [],
    serialized: {},
    contexts: [],
    textureSrgb: {},
  };

  it("place la caméra dans les unités d'objet du mesh", () => {
    // Des fragments ajoutent un axe unitaire à la position de la caméra en
    // espace objet : la taille du mesh compte, pas seulement le rapport.
    const { scene } = sceneFromDump(recipe, dump, 0.72, 3, {
      file: "level",
      canvas: "Canevas",
      rect: "Ancre",
      camera: "Caméra",
      fovDeg: 60,
      cameraRotation: [0, 0, 0, 1],
      view: {
        distance: 1.5,
        offset: [0.5, 0],
        screenFraction: 0.6,
        scaled: false,
        parked: false,
      },
    });
    expect(scene.faceHeight).toBe(8.9);
    expect(scene.cameraDistance).toBeCloseTo(13.2, 6);
    expect(scene.cameraOffset[0]).toBeCloseTo(4.4, 6);
  });

  it("sans vue lue, garde la distance réglée en hauteurs de face", () => {
    const { scene } = sceneFromDump(recipe, dump, 0.72, 3);
    expect(scene.cameraDistance).toBeCloseTo(26.7, 6);
    const bare = { ...dump, faceHeight: null, cardHeight: null };
    expect(sceneFromDump(recipe, bare, 0.72, 3).scene).toMatchObject({
      faceHeight: 1,
      cameraDistance: 3,
    });
  });
});

describe("declaredViewIndex", () => {
  const view = (canvas: string, scaled = false): CardContext => ({
    file: "level",
    canvas,
    rect: POKEMON_CLIENT_CARD_VIEW.rect,
    camera: "Caméra",
    fovDeg: 60,
    cameraRotation: [0, 0, 0, 1],
    view: {
      distance: 1,
      offset: [0, 0],
      screenFraction: 0.6,
      scaled,
      parked: false,
    },
  });

  it("ouvre le banc sur la vue que le pack déclare", () => {
    const recipe = clientSceneRecipe(POKEMON_EFFECT_PACK_ID);
    const { canvas } = POKEMON_CLIENT_CARD_VIEW;
    const views = [view("Autre"), view(canvas, true), view(canvas)];
    expect(declaredViewIndex(recipe, views)).toBe(2);
    expect(declaredViewIndex(recipe, [view("Autre")])).toBe(0);
    expect(declaredViewIndex(null, views)).toBe(0);
  });
});
