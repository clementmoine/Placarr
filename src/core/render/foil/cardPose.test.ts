import { describe, expect, it } from "vitest";

import {
  basisFacingCamera,
  cardFrame,
  objectToWorldColumns,
  tiltedBasis,
  varyingPacking,
  viewColumns,
  worldToObjectColumns,
  type CardBasis,
  type Vec3,
} from "./cardPose";

/** Carte face à une caméra sans rotation, comme Unity la pose. */
const FACING: CardBasis = {
  tangent: [1, 0, 0],
  bitangent: [0, 1, 0],
  normal: [0, 0, -1],
};

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Produit matrice (colonnes) × vecteur. */
function apply(columns: number[][], v: Vec3): Vec3 {
  return [0, 1, 2].map(
    (row) =>
      columns[0]![row]! * v[0] +
      columns[1]![row]! * v[1] +
      columns[2]![row]! * v[2],
  ) as unknown as Vec3;
}

function expectVec(actual: Vec3, expected: Vec3) {
  actual.forEach((value, i) => expect(value).toBeCloseTo(expected[i]!, 6));
}

describe("tiltedBasis", () => {
  it("rend la pose de repos sans inclinaison", () => {
    const basis = tiltedBasis(FACING, 0, 0);
    expectVec(basis.tangent, FACING.tangent);
    expectVec(basis.bitangent, FACING.bitangent);
    expectVec(basis.normal, FACING.normal);
  });

  it("penche la normale vers le côté demandé, de l'angle demandé", () => {
    const reach = Math.tan((18 * Math.PI) / 180);
    const right = tiltedBasis(FACING, reach, 0);
    expect(dot(right.normal, FACING.tangent)).toBeCloseTo(
      Math.sin((18 * Math.PI) / 180),
      6,
    );
    const up = tiltedBasis(FACING, 0, reach);
    expect(dot(up.normal, FACING.bitangent)).toBeGreaterThan(0);
    expect(dot(up.normal, FACING.tangent)).toBeCloseTo(0, 6);
  });

  it("garde une base orthonormée, tangente perpendiculaire au haut de repos", () => {
    const { tangent, bitangent, normal } = tiltedBasis(FACING, 0.3, -0.2);
    for (const axis of [tangent, bitangent, normal]) {
      expect(dot(axis, axis)).toBeCloseTo(1, 6);
    }
    expect(dot(tangent, bitangent)).toBeCloseTo(0, 6);
    expect(dot(tangent, normal)).toBeCloseTo(0, 6);
    expect(dot(bitangent, normal)).toBeCloseTo(0, 6);
    // Même construction qu'une rotation « regarde la cible, haut fixe ».
    expect(dot(tangent, FACING.bitangent)).toBeCloseTo(0, 6);
  });
});

describe("matrices objet ↔ monde", () => {
  it("ramène la normale monde sur l'axe Z de l'objet, quelle que soit l'inclinaison", () => {
    for (const [x, y] of [
      [0, 0],
      [0.3, 0],
      [-0.2, 0.25],
    ] as const) {
      const basis = tiltedBasis(FACING, x, y);
      expectVec(apply(worldToObjectColumns(basis), basis.normal), [0, 0, 1]);
      expectVec(apply(objectToWorldColumns(basis), [0, 0, 1]), basis.normal);
      expectVec(apply(objectToWorldColumns(basis), [1, 0, 0]), basis.tangent);
    }
  });
});

describe("basisFacingCamera", () => {
  it("tourne la face vers une caméra sans rotation", () => {
    const basis = basisFacingCamera([0, 0, 0, 1]);
    expectVec(basis.tangent, FACING.tangent);
    expectVec(basis.bitangent, FACING.bitangent);
    expectVec(basis.normal, FACING.normal);
  });

  it("suit une caméra qui plonge vers une table", () => {
    const { normal } = basisFacingCamera([0.5225, 0, 0, 0.8526]);
    expect(normal[1]).toBeCloseTo(0.891, 2);
    expect(normal[2]).toBeCloseTo(-0.454, 2);
  });
});

describe("cardFrame", () => {
  const MAX = 18;
  /** Face de 6 × 9 unités d'objet, caméra à 12 unités. */
  const VIEWPOINT = { width: 6, height: 9, eyeDistance: 12 };

  it("pose déclarée : les matrices suivent l'inclinaison", () => {
    for (const [x, y] of [
      [0, 0],
      [1, 0],
      [-0.6, 0.8],
    ] as const) {
      const frame = cardFrame(FACING, VIEWPOINT, x, y, MAX);
      const { tangent, bitangent, normal } = frame.basis;
      expectVec(apply(frame.worldToObject, normal), [0, 0, 1]);
      expectVec(apply(frame.worldToObject, tangent), [1, 0, 0]);
      expectVec(apply(frame.worldToObject, bitangent), [0, 1, 0]);
      expectVec(apply(frame.objectToWorld, [0, 0, 1]), normal);
      // La normale du mesh, en espace objet, ne bouge pas.
      expectVec(frame.objectNormal, [0, 0, 1]);
    }
  });

  it("pose déclarée : le côté sous le pointeur recule, de l'amplitude de l'app", () => {
    // Pointeur à droite : la normale penche à droite.
    const right = cardFrame(FACING, VIEWPOINT, 1, 0, MAX).basis.normal;
    expect(dot(right, FACING.tangent)).toBeCloseTo(
      Math.sin((MAX * Math.PI) / 180),
      6,
    );
    // Pointeur en bas (y vers le bas, comme le pointeur) : elle penche en bas.
    const bottom = cardFrame(FACING, VIEWPOINT, 0, 1, MAX).basis.normal;
    expect(dot(bottom, FACING.bitangent)).toBeCloseTo(
      -Math.sin((MAX * Math.PI) / 180),
      6,
    );
  });

  it("pose déclarée : face à la lumière du client au repos", () => {
    const light: Vec3 = [0, 0, -1];
    expect(
      dot(cardFrame(FACING, VIEWPOINT, 0, 0, MAX).basis.normal, light),
    ).toBe(1);
    expect(
      dot(cardFrame(FACING, VIEWPOINT, 1, 1, MAX).basis.normal, light),
    ).toBeLessThan(1);
  });

  it("pose déclarée : la caméra est fixe, dans l'axe de la face au repos", () => {
    const rest = cardFrame(FACING, VIEWPOINT, 0, 0, MAX);
    expectVec(cardFrame(FACING, VIEWPOINT, 1, -1, MAX).camera, rest.camera);
    // La carte fait face à sa caméra : vue de face, N·V = 1 au centre.
    const distance = Math.hypot(...rest.camera);
    expect(dot(rest.camera, FACING.normal)).toBeCloseTo(distance, 6);
    // Distance et taille de la scène, dans la même unité.
    expect(distance).toBeCloseTo(12, 6);
    expect(rest.size).toEqual([6, 9]);
  });

  it("pose déclarée sans caméra attestée : taille et distance neutres, ensemble", () => {
    const frame = cardFrame(FACING, null, 0, 0, MAX);
    const neutral = cardFrame(null, null, 0, 0, MAX);
    expect(frame.size).toEqual(neutral.size);
    expect(Math.hypot(...frame.camera)).toBeCloseTo(
      Math.hypot(...neutral.camera),
      6,
    );
  });

  it("sans pose déclarée, une caméra seule ne change rien", () => {
    expect(cardFrame(null, VIEWPOINT, 0.3, 0.2, MAX)).toEqual(
      cardFrame(null, null, 0.3, 0.2, MAX),
    );
  });

  it("sans pose déclarée : pose neutre du moteur, inchangée", () => {
    const rest = cardFrame(null, null, 0, 0, MAX);
    expectVec(rest.basis.tangent, [1, 0, 0]);
    expectVec(rest.basis.bitangent, [0, 0, 1]);
    expectVec(rest.basis.normal, [0, 1, 0]);
    expectVec(rest.camera, [0, 1.7, 1.3]);
    expect(rest.size[1]).toBeCloseTo(0.24, 10);
    expect(rest.size[0] / rest.size[1]).toBeCloseTo(0.7187859711391763, 10);

    const reach = Math.tan((MAX * Math.PI) / 180);
    const tipped = cardFrame(null, null, 1, 0.5, MAX);
    const length = Math.hypot(reach, 1, 0.5 * reach);
    expectVec(tipped.basis.normal, [
      reach / length,
      1 / length,
      (0.5 * reach) / length,
    ]);
    // Pas d'espace objet : matrices à l'identité, normale « objet » = monde.
    expect(tipped.worldToObject).toEqual([
      [1, 0, 0, 0],
      [0, 1, 0, 0],
      [0, 0, 1, 0],
      [0, 0, 0, 1],
    ]);
    expect(tipped.objectToWorld).toEqual(tipped.worldToObject);
    expectVec(tipped.objectNormal, tipped.basis.normal);
    expectVec(tipped.camera, rest.camera);
  });
});

describe("varyingPacking", () => {
  const rows = `in highp vec2 vs_TEXCOORD0;
in highp vec4 vs_TEXCOORD1;
in highp vec4 vs_TEXCOORD2;
in highp vec4 vs_TEXCOORD3;`;
  const vectors = `in highp vec3 vs_NORMAL0;
in highp vec4 vs_TEXCOORD1;
in highp vec4 vs_TEXCOORD2;
in highp vec4 vs_TEXCOORD3;
in highp vec4 vs_TEXCOORD4;`;

  it("reconnaît les deux conventions dans les déclarations du fragment", () => {
    expect(varyingPacking(rows)).toBe("rows");
    expect(varyingPacking(vectors)).toBe("vectors");
  });
});

describe("sens de la face dans son mesh", () => {
  /** Face tournée vers -Z en espace objet. */
  const face = FACING;

  it("au repos, une carte qui n'est pas tournée garde des matrices identité", () => {
    const { objectToWorld, worldToObject, objectNormal } = cardFrame(
      FACING,
      null,
      0,
      0,
      18,
      face,
    );
    expectVec(apply(objectToWorld, [1, 0, 0]), [1, 0, 0]);
    expectVec(apply(objectToWorld, [0, 1, 0]), [0, 1, 0]);
    expectVec(apply(objectToWorld, [0, 0, 1]), [0, 0, 1]);
    expectVec(apply(worldToObject, [0, 0, 1]), [0, 0, 1]);
    expectVec(objectNormal, [0, 0, -1]);
  });

  it("inclinée, amène la normale objet sur la normale monde, et retour", () => {
    const frame = cardFrame(FACING, null, 0.6, -0.4, 18, face);
    expectVec(
      apply(frame.objectToWorld, frame.objectNormal),
      frame.basis.normal,
    );
    expectVec(
      apply(frame.worldToObject, frame.basis.normal),
      frame.objectNormal,
    );
  });
});

describe("viewColumns", () => {
  const eyed = (columns: number[][], point: Vec3): Vec3 =>
    [0, 1, 2].map(
      (row) => apply(columns, point)[row]! + columns[3]![row]!,
    ) as unknown as Vec3;

  it("met la carte devant l'œil, son haut en haut et sa droite à droite", () => {
    for (const rest of [FACING, null]) {
      const { basis, camera, view } = cardFrame(rest, null, 0, 0, 14);
      expectVec(eyed(view, camera), [0, 0, 0]);
      // Unity regarde vers -Z.
      const card = eyed(view, [0, 0, 0]);
      expect(card[0]).toBeCloseTo(0, 6);
      expect(card[1]).toBeCloseTo(0, 6);
      expect(card[2]).toBeCloseTo(-Math.hypot(...camera), 6);
      expect(apply(view, basis.tangent)[0]).toBeCloseTo(1, 6);
      expect(apply(view, basis.bitangent)[1]).toBeGreaterThan(0);
    }
  });

  it("garde des axes perpendiculaires quand le haut est penché", () => {
    const view = viewColumns([0, 1.7, 1.3], [0, 0, 1]);
    const [right, up, back] = [0, 1, 2].map(
      (row) => [0, 1, 2].map((i) => view[i]![row]!) as unknown as Vec3,
    );
    expect(dot(right!, up!)).toBeCloseTo(0, 6);
    expect(dot(up!, back!)).toBeCloseTo(0, 6);
    expect(dot(up!, up!)).toBeCloseTo(1, 6);
  });
});

it("reconnaît les varyings d'un Shader Graph éclairé", () => {
  const graph = "in highp  vec3 vs_INTERP2;\nin highp  vec3 vs_INTERP3;";
  expect(varyingPacking(graph)).toBe("graph");
  // Shader Graph sans éclairage : seulement des UV.
  expect(varyingPacking("in highp  vec4 vs_INTERP0;")).toBe("rows");
});
