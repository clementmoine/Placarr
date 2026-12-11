import { describe, expect, it } from "vitest";

import {
  labelAtlasTransform,
  labelFrame,
  labelVerticalInAtlas,
  type LabelMesh,
} from "./labelFrame";

/**
 * Un quad face +Z (normale vers l'observateur), 2 × 1 en monde, dont l'UV
 * couvre `rect`, avec `u` et `v` orientés comme demandé.
 */
function quad(
  uvAt: (x: number, y: number) => [number, number],
  normalZ: 1 | -1 = 1,
  z = 0,
): LabelMesh {
  // Coins en monde : x ∈ [-1, 1] vers la droite, y ∈ [-0.5, 0.5] vers le haut.
  const corners: [number, number][] = [
    [-1, 0.5],
    [1, 0.5],
    [1, -0.5],
    [-1, -0.5],
  ];
  const positions = corners.flatMap(([x, y]) => [x, y, z]);
  // Coordonnées de l'étiquette (x à droite, y vers le bas, carré unité).
  const uvs = corners.flatMap(([x, y]) => uvAt((x + 1) / 2, 0.5 - y));
  // Sens trigonométrique vu de +Z : normale +Z.
  const indices = normalZ === 1 ? [3, 2, 1, 3, 1, 0] : [3, 1, 2, 3, 0, 1];
  return { positions, uvs, indices };
}

const RECT = { left: 0.25, top: 0.5, width: 0.5, height: 0.25 };

describe("labelFrame", () => {
  it("lit la normale et le haut de l'étiquette dans sa géométrie", () => {
    // Étiquette droite dans l'atlas : haut de l'étiquette = haut de l'atlas.
    const mesh = quad((x, y) => [0.25 + x * 0.5, 0.5 + y * 0.25]);
    const frame = labelFrame(mesh, RECT, "up");
    expect(frame).not.toBeNull();
    expect(frame!.normal.map((n) => Math.round(n) + 0)).toEqual([0, 0, 1]);
    expect(frame!.up.map((n) => Math.round(n) + 0)).toEqual([0, 1, 0]);
    expect(frame!.right.map((n) => Math.round(n) + 0)).toEqual([1, 0, 0]);
  });

  it("retrouve le haut d'une étiquette tournée dans l'atlas", () => {
    // Le haut de l'étiquette pointe vers le bas de l'atlas (tournée de 180°).
    const mesh = quad((x, y) => [0.75 - x * 0.5, 0.75 - y * 0.25]);
    const frame = labelFrame(mesh, RECT, "down");
    expect(frame!.up.map((n) => Math.round(n) + 0)).toEqual([0, 1, 0]);
  });

  it("choisit la face extérieure quand les deux faces d'un disque partagent l'UV", () => {
    // Une pastille fine : face avant à z = 0.15, face arrière (cachée dans la
    // coque) à z = 0.13, même UV. Le centre du modèle est à l'origine.
    const uvAt = (x: number, y: number): [number, number] => [
      0.25 + x * 0.5,
      0.5 + y * 0.25,
    ];
    const front = quad(uvAt, 1, 0.15);
    const back = quad(uvAt, -1, 0.13);
    const mesh: LabelMesh = {
      positions: [
        ...Array.from(front.positions),
        ...Array.from(back.positions),
      ],
      uvs: [...Array.from(front.uvs), ...Array.from(back.uvs)],
      indices: [
        ...Array.from(front.indices),
        ...Array.from(back.indices).map((i) => i + 4),
      ],
    };
    const frame = labelFrame(mesh, RECT, "up", [0, 0, 0]);
    expect(frame!.normal.map((n) => Math.round(n) + 0)).toEqual([0, 0, 1]);
  });

  it("ignore les triangles hors de la fenêtre", () => {
    const mesh = quad((x, y) => [x * 0.1, y * 0.1]);
    expect(labelFrame(mesh, RECT, "up")).toBeNull();
  });
});

describe("labelAtlasTransform", () => {
  const apply = (
    [a, b, c, d, e, f]: number[],
    x: number,
    y: number,
  ): [number, number] => [a * x + c * y + e, b * x + d * y + f];

  it("pose l'étiquette droite sur sa fenêtre de l'atlas", () => {
    const mesh = quad((x, y) => [0.25 + x * 0.5, 0.5 + y * 0.25]);
    const t = labelAtlasTransform(
      labelFrame(mesh, RECT, "up")!,
      RECT,
      100,
      100,
    );
    expect(apply(t, 0, 0)).toEqual([25, 50]);
    expect(apply(t, 1, 1)).toEqual([75, 75]);
  });

  it("retourne et miroite l'étiquette comme le fait l'UV du modèle", () => {
    // Haut vers le bas de l'atlas et u qui croît vers la gauche du monde.
    const mesh = quad((x, y) => [0.75 - x * 0.5, 0.75 - y * 0.25]);
    const t = labelAtlasTransform(
      labelFrame(mesh, RECT, "down")!,
      RECT,
      100,
      100,
    );
    expect(apply(t, 0, 0)).toEqual([75, 75]);
    expect(apply(t, 1, 0)).toEqual([25, 75]);
    expect(apply(t, 0, 1)).toEqual([75, 50]);
  });

  it("couche l'étiquette quand le haut suit l'axe u", () => {
    // Haut de l'étiquette vers la gauche de l'atlas : u décroît vers le haut.
    const rect = { left: 0, top: 0, width: 1, height: 1 };
    const mesh = quad((x, y) => [y, 1 - x]);
    const t = labelAtlasTransform(
      labelFrame(mesh, rect, "left")!,
      rect,
      10,
      20,
    );
    expect(apply(t, 0, 0)).toEqual([0, 20]);
    expect(apply(t, 1, 0)).toEqual([0, 0]);
    expect(apply(t, 0, 1)).toEqual([10, 20]);
  });
});

describe("labelVerticalInAtlas", () => {
  const along = (
    axis: ReturnType<typeof labelVerticalInAtlas>,
    labelY: number,
  ) => axis.origin + axis.span * labelY;

  it("donne la hauteur de l'étiquette le long de v quand elle est droite", () => {
    const mesh = quad((x, y) => [0.25 + x * 0.5, 0.5 + y * 0.25]);
    const axis = labelVerticalInAtlas(labelFrame(mesh, RECT, "up")!, RECT);
    expect(axis.onU).toBe(false);
    expect(along(axis, 0)).toBeCloseTo(0.5);
    expect(along(axis, 1)).toBeCloseTo(0.75);
  });

  it("suit une étiquette retournée dans l'atlas", () => {
    const mesh = quad((x, y) => [0.75 - x * 0.5, 0.75 - y * 0.25]);
    const axis = labelVerticalInAtlas(labelFrame(mesh, RECT, "down")!, RECT);
    expect(axis.onU).toBe(false);
    expect(along(axis, 0)).toBeCloseTo(0.75);
    expect(along(axis, 1)).toBeCloseTo(0.5);
  });

  it("passe sur u quand l'étiquette est couchée dans l'atlas", () => {
    // Le haut de l'étiquette court le long de u.
    const mesh = quad((x, y) => [0.25 + y * 0.5, 0.5 + x * 0.25]);
    const axis = labelVerticalInAtlas(labelFrame(mesh, RECT, "left")!, RECT);
    expect(axis.onU).toBe(true);
    expect(along(axis, 0)).toBeCloseTo(0.25);
    expect(along(axis, 1)).toBeCloseTo(0.75);
  });
});
