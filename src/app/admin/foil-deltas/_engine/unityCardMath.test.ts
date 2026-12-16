import { describe, expect, it } from "vitest";

import {
  advanceGlobal,
  basisFacingCamera,
  cameraPosition,
  cardBasisFromPointer,
  cssAnglesFromPointer,
  declaredUniforms,
  objectToWorldColumns,
  squarePlacement,
  varyingPacking,
  worldToObjectColumns,
  type UnityCardBasis,
  type UnityCardScene,
  type Vec3,
} from "./unityCardMath";

const FRONT: UnityCardBasis = {
  tangent: [1, 0, 0],
  bitangent: [0, 1, 0],
  normal: [0, 0, -1],
};

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** `M · v` pour une matrice donnée en colonnes. */
function apply(columns: number[][], v: Vec3): Vec3 {
  return [0, 1, 2].map(
    (row) =>
      columns[0]![row]! * v[0] +
      columns[1]![row]! * v[1] +
      columns[2]![row]! * v[2],
  ) as unknown as Vec3;
}

describe("cardBasisFromPointer", () => {
  it("rend la pose de repos sans pointeur", () => {
    const basis = cardBasisFromPointer(FRONT, 40, 0, 0);
    expect(basis.normal).toEqual([0, 0, -1]);
    expect(basis.tangent[0]).toBeCloseTo(1);
    expect(basis.bitangent[1]).toBeCloseTo(1);
  });

  it("incline la normale de l'angle déclaré au bord", () => {
    const basis = cardBasisFromPointer(FRONT, 40, 1, 0);
    const angle = (Math.acos(dot(basis.normal, FRONT.normal)) * 180) / Math.PI;
    expect(angle).toBeCloseTo(40, 5);
    // Le côté sous le pointeur recule : la normale penche vers lui.
    expect(basis.normal[0]).toBeGreaterThan(0);
  });

  it("borne le déport en norme, pas par axe", () => {
    const corner = cardBasisFromPointer(FRONT, 40, 1, 1);
    const angle = (Math.acos(dot(corner.normal, FRONT.normal)) * 180) / Math.PI;
    expect(angle).toBeCloseTo(40, 5);
  });

  it("garde une base orthonormée", () => {
    const { tangent, bitangent, normal } = cardBasisFromPointer(
      FRONT,
      40,
      0.6,
      -0.7,
    );
    expect(dot(tangent, bitangent)).toBeCloseTo(0, 6);
    expect(dot(tangent, normal)).toBeCloseTo(0, 6);
    expect(dot(bitangent, normal)).toBeCloseTo(0, 6);
    expect(dot(tangent, tangent)).toBeCloseTo(1, 6);
  });
});

describe("matrices objet ↔ monde", () => {
  it("ramène la normale monde sur l'axe Z de l'objet, quelle que soit l'inclinaison", () => {
    for (const [x, y] of [
      [0, 0],
      [1, 0],
      [-0.4, 0.8],
    ] as const) {
      const basis = cardBasisFromPointer(FRONT, 40, x, y);
      const objectNormal = apply(worldToObjectColumns(basis), basis.normal);
      expect(objectNormal[0]).toBeCloseTo(0, 6);
      expect(objectNormal[1]).toBeCloseTo(0, 6);
      expect(objectNormal[2]).toBeCloseTo(1, 6);
    }
  });

  it("renvoie l'axe Z de l'objet sur la normale monde", () => {
    const basis = cardBasisFromPointer(FRONT, 40, 0.5, 0.5);
    const world = apply(objectToWorldColumns(basis), [0, 0, 1]);
    expect(world[0]).toBeCloseTo(basis.normal[0], 6);
    expect(world[2]).toBeCloseTo(basis.normal[2], 6);
  });
});

describe("scène", () => {
  const scene: UnityCardScene = {
    uvRect: null,
    aspect: 0.72,
    rest: FRONT,
    cameraDistance: 3,
    cameraOffset: [0, 0],
    maxTiltDeg: 40,
    propertyBlock: { floats: {}, vectors: {} },
    globals: [],
  };

  it("pose la caméra sur la normale au repos", () => {
    expect(cameraPosition(scene)).toEqual([0, 0, -3]);
  });

  it("écarte la caméra quand la carte n'est pas sur l'axe optique", () => {
    // Carte à droite de l'axe : la caméra est à sa gauche.
    const position = cameraPosition({ ...scene, cameraOffset: [0.5, 0] });
    expect(position[0]).toBeCloseTo(-0.5);
    expect(position[2]).toBeCloseTo(-3);
  });

  it("tourne la face vers une caméra sans rotation", () => {
    const basis = basisFacingCamera([0, 0, 0, 1]);
    expect(basis.normal).toEqual([0, 0, -1]);
    expect(basis.tangent).toEqual([1, 0, 0]);
  });

  it("suit une caméra qui plonge vers une table", () => {
    // Rotation de 63° autour de X : la face regarde vers le haut et l'arrière.
    const half = (62.9 * Math.PI) / 360;
    const basis = basisFacingCamera([Math.sin(half), 0, 0, Math.cos(half)]);
    expect(basis.normal[1]).toBeCloseTo(0.89, 2);
    expect(basis.normal[2]).toBeCloseTo(-0.456, 2);
    expect(basis.tangent[0]).toBeCloseTo(1);
  });

  it("donne à l'élément CSS l'angle du shader", () => {
    const angles = cssAnglesFromPointer(40, 1, 0);
    expect(angles.rotateYDeg).toBeCloseTo(40, 5);
    expect(angles.rotateXDeg).toBeCloseTo(0, 5);
  });
});

describe("squarePlacement", () => {
  it("replace la carte recadrée dans sa texture carrée", () => {
    const placed = squarePlacement(
      { u0: 0.14, v0: 0, u1: 0.86, v1: 1 },
      720,
      1000,
    );
    expect(placed).toEqual({
      size: 1000,
      x: 140,
      y: 0,
      width: 720,
      height: 1000,
    });
  });
});

describe("advanceGlobal", () => {
  const driver = {
    name: "_T",
    kind: "accumulatedTime" as const,
    speed: 2,
    wrap: 10,
  };

  it("cumule le temps à la vitesse déclarée", () => {
    expect(advanceGlobal(driver, 1, 0.5)).toBeCloseTo(2);
  });

  it("replie sur la période", () => {
    expect(advanceGlobal(driver, 9, 1)).toBeCloseTo(1);
  });
});

describe("lecture du fragment", () => {
  const rows = `
uniform 	vec4 _Time;
uniform 	float _GlobalAnim;
UNITY_LOCATION(0) uniform mediump sampler2D _CardEtch;
in highp  vec2 vs_TEXCOORD0;
in highp  vec4 vs_TEXCOORD1;`;
  const vectors = `
in highp  vec4 vs_TEXCOORD0;
in highp  vec3 vs_NORMAL0;
in highp  vec4 vs_TEXCOORD4;`;

  it("reconnaît les deux conventions de varyings", () => {
    expect(varyingPacking(rows)).toBe("rows");
    expect(varyingPacking(vectors)).toBe("vectors");
  });

  it("liste les uniformes avec leur type", () => {
    const uniforms = declaredUniforms(rows);
    expect(uniforms.get("_Time")).toBe("vec4");
    expect(uniforms.get("_GlobalAnim")).toBe("float");
    expect(uniforms.get("_CardEtch")).toBe("sampler2D");
  });
});
