import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { cardFrame } from "@/core/render/foil/cardPose";
import { meshFace, parseFoilScene, restPose } from "@/core/render/foil/scene";
import type { CardContext } from "@/lib/unity/serializedInstances";

import {
  buildFoilScene,
  FOIL_SCENE_FILE,
  viewFromDeclaration,
  syncFoilSceneFile,
} from "./foilScene";

const QUAD = {
  mesh: "Card",
  uvRect: { u0: 0.142, u1: 0.858, v0: 0, v1: 1 },
  size: { width: 6.4, height: 8.9 },
  source: "sharedassets1.assets",
} as const;

/** Une vue de carte lue dans une scène du client. */
function view(
  canvas: string,
  over: Partial<Omit<CardContext, "view">> & {
    view?: Partial<CardContext["view"]>;
  } = {},
): CardContext {
  return {
    file: "level4",
    canvas,
    rect: "Ancre",
    camera: "Cam",
    fovDeg: 60,
    cameraRotation: [0, 0, 0, 1],
    ...over,
    view: {
      screenFraction: 0.6,
      distance: 1.5,
      offset: [0, 0],
      parked: false,
      scaled: false,
      ...over.view,
    },
  };
}

const DECLARED = { canvas: "Fiche", rect: "Ancre" };

const VIEWS = [
  view("Boutique", { view: { screenFraction: 0.85, distance: 1 } }),
  view("Fiche"),
  view("Fiche", { view: { offset: [-2, 4], parked: true } }),
  // Échelle d'animation sérialisée : pas la taille à l'affichage.
  view("Fiche", { view: { distance: 2.2, scaled: true } }),
  view("Table", { fovDeg: 20, cameraRotation: [0.5225, 0, 0, 0.8526] }),
];

const CLIENT = {
  cardViews: VIEWS,
  cardHeight: { value: 8.8, source: "Client.dll, Carte::.cctor (hauteur)" },
  propertyBlock: {
    _Limit: { value: 0.7, source: "Client.dll, Props::Default" },
    _PerCard: { value: null, source: null },
  },
  globals: {
    _Clock: {
      value: { speed: 1, wrap: 800 },
      source: "Client.dll, Clock::Update",
    },
  },
};

describe("buildFoilScene", () => {
  it("écrit le rectangle du mesh avec le fichier et le mesh qui le portent", () => {
    const file = buildFoilScene({ quad: QUAD, client: null });
    expect(file.mesh.uvRect).toEqual({
      value: QUAD.uvRect,
      source: "sharedassets1.assets, mesh Card",
    });
    // Ce que l'extraction écrit, le core le relit tel quel.
    expect(parseFoilScene(file)?.mesh.uvRect.value).toEqual(QUAD.uvRect);
  });

  it("une carte de face est le mesh tourné d'un demi-tour, pas son miroir", () => {
    const face = {
      tangent: [-1, 0, 0],
      bitangent: [0, 1, 0],
      normal: [0, 0, 1],
    } as const;
    const scene = parseFoilScene(
      buildFoilScene(
        { quad: { ...QUAD, face }, client: CLIENT },
        null,
        DECLARED,
      ),
    );
    const frame = cardFrame(restPose(scene), null, 0, 0, 18, meshFace(scene));
    // `CardModelAnchor` du client : demi-tour autour de Y.
    expect(frame.objectToWorld.flat().map((c) => c + 0)).toEqual([
      -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1,
    ]);
  });

  it("écrit le bloc et les globaux lus, que le core relit tels quels", () => {
    const file = buildFoilScene({ quad: QUAD, client: CLIENT });
    const scene = parseFoilScene(file);
    expect(scene?.propertyBlock).toEqual(CLIENT.propertyBlock);
    expect(scene?.globals).toEqual(CLIENT.globals);
  });

  it("écrit la pose et la caméra de la vue déclarée, que le core relit", () => {
    const file = buildFoilScene({ quad: QUAD, client: CLIENT }, null, DECLARED);
    expect(file.pose.rest).toEqual({
      value: { tangent: [1, 0, 0], bitangent: [0, 1, 0], normal: [0, 0, -1] },
      source:
        "level4, Fiche / Ancre, caméra Cam de rotation (0, 0, 0, 1) : la carte lui fait face ; même pose pour 4 vues sur 5",
    });
    expect(file.camera.fovDeg).toEqual({
      value: 60,
      source: "level4, Fiche / Ancre, caméra Cam",
    });
    // 1,5 hauteur de carte de référence, en unités d'objet du mesh.
    expect(file.camera.distance.value).toBeCloseTo(13.2, 6);
    expect(file.camera.distance.source).toBe(
      "level4, Fiche / Ancre, caméra Cam : 1.5 hauteurs de carte (écran 16:9) × 8.8 (Client.dll, Carte::.cctor (hauteur))",
    );
    const scene = parseFoilScene(file);
    expect(scene?.pose.rest).toEqual(file.pose.rest);
    expect(scene?.camera).toEqual(file.camera);
    expect(scene?.mesh.size.value).toEqual(QUAD.size);
  });

  it("ne prend pas une autre vue quand la vue déclarée n'est pas lue", () => {
    const absent = { canvas: "Absente", rect: "Ancre" };
    expect(viewFromDeclaration(VIEWS, absent)).toBeNull();
    expect(
      buildFoilScene({ quad: QUAD, client: CLIENT }, null, absent),
    ).toMatchObject({
      pose: { rest: { value: null, source: null } },
      camera: {
        distance: { value: null, source: null },
        fovDeg: { value: null, source: null },
      },
    });
  });

  it("ne tranche pas entre deux rectangles qui ne voient pas la carte pareil", () => {
    expect(
      viewFromDeclaration(
        [view("Fiche"), view("Fiche", { view: { distance: 3 } })],
        DECLARED,
      ),
    ).toBeNull();
  });

  it("sans hauteur de carte lue, ne donne pas de distance", () => {
    const client = { ...CLIENT, cardHeight: { value: null, source: null } };
    const file = buildFoilScene({ quad: QUAD, client }, null, DECLARED);
    expect(file.camera.distance).toEqual({ value: null, source: null });
    expect(file.camera.fovDeg.value).toBe(60);
  });

  it("n'écrit aucune valeur sans source", () => {
    expect(buildFoilScene({ quad: null, client: null })).toMatchObject({
      mesh: {
        uvRect: { value: null, source: null },
        size: { value: null, source: null },
      },
      pose: { rest: { value: null, source: null } },
      propertyBlock: {},
      globals: {},
    });
  });

  it("garde ce qui était attesté quand le client n'est pas lu", () => {
    const before = buildFoilScene(
      { quad: QUAD, client: CLIENT },
      null,
      DECLARED,
    );
    expect(
      buildFoilScene({ quad: null, client: null }, before, DECLARED),
    ).toEqual(before);
  });
});

describe("syncFoilSceneFile", () => {
  it("sans client posé, écrit le mesh seul et ne perd rien ensuite", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "foil-scene-"));
    try {
      const foilDir = path.join(root, "foil");
      const stagingDir = path.join(root, "staging");
      mkdirSync(stagingDir);
      const first = await syncFoilSceneFile({
        foilDir,
        stagingDir,
        quad: QUAD,
      });
      const again = await syncFoilSceneFile({
        foilDir,
        stagingDir,
        quad: null,
      });
      expect(again).toEqual(first);
      expect(
        JSON.parse(readFileSync(path.join(foilDir, FOIL_SCENE_FILE), "utf8")),
      ).toEqual(first);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
