import { describe, expect, it } from "vitest";

import {
  cardViewpoint,
  foilTimeAt,
  meshUvTransform,
  parseFoilScene,
  propertyBlockValue,
  restPose,
} from "./scene";

const RECT = { u0: 0.14, v0: 0, u1: 0.86, v1: 1 };

describe("parseFoilScene", () => {
  it("garde le rectangle d'UV et sa preuve", () => {
    const scene = parseFoilScene({
      version: 1,
      mesh: { uvRect: { value: RECT, source: "sharedassets1.assets, mesh X" } },
    });
    expect(scene?.mesh.uvRect).toEqual({
      value: RECT,
      source: "sharedassets1.assets, mesh X",
    });
  });

  it("laisse à null une valeur absente, sans en inventer", () => {
    expect(parseFoilScene({ version: 1 })?.mesh.uvRect).toEqual({
      value: null,
      source: null,
    });
    expect(
      parseFoilScene({ mesh: { uvRect: { value: null, source: null } } })?.mesh
        .uvRect.value,
    ).toBeNull();
  });

  it("refuse un rectangle illisible ou vide plutôt que de le corriger", () => {
    for (const value of [
      { u0: 0.5, v0: 0, u1: 0.5, v1: 1 },
      { u0: "a", v0: 0, u1: 1, v1: 1 },
      { u0: 0, v0: 0, u1: 1 },
    ]) {
      expect(
        parseFoilScene({ mesh: { uvRect: { value, source: "x" } } })?.mesh
          .uvRect.value,
      ).toBeNull();
    }
  });

  it("rend null pour un fichier absent", () => {
    expect(parseFoilScene(null)).toBeNull();
    expect(parseFoilScene("scene")).toBeNull();
  });
});

describe("pose de la carte", () => {
  const REST = {
    tangent: [1, 0, 0],
    bitangent: [0, 1, 0],
    normal: [0, 0, -1],
  };

  it("garde la pose au repos et sa preuve", () => {
    const scene = parseFoilScene({
      pose: { rest: { value: REST, source: "level4, caméra X" } },
    });
    expect(scene?.pose.rest).toEqual({
      value: REST,
      source: "level4, caméra X",
    });
    expect(restPose(scene)).toEqual(REST);
  });

  it("laisse à null une pose absente, sans en inventer", () => {
    const scene = parseFoilScene({ version: 1 });
    expect(scene?.pose.rest).toEqual({ value: null, source: null });
    expect(restPose(scene)).toBeNull();
    expect(restPose(undefined)).toBeNull();
  });

  it("refuse une base illisible ou non orthonormée plutôt que de la corriger", () => {
    for (const value of [
      { tangent: [1, 0, 0], bitangent: [0, 1, 0] },
      { tangent: [1, 0], bitangent: [0, 1, 0], normal: [0, 0, -1] },
      { tangent: [2, 0, 0], bitangent: [0, 1, 0], normal: [0, 0, -1] },
      { tangent: [1, 0, 0], bitangent: [1, 0, 0], normal: [0, 0, -1] },
    ]) {
      expect(
        parseFoilScene({ pose: { rest: { value, source: "x" } } })?.pose.rest
          .value,
      ).toBeNull();
    }
  });
});

describe("caméra de la carte", () => {
  const size = { value: { width: 6.4, height: 8.9 }, source: "mesh X" };
  const camera = {
    distance: { value: 12.6, source: "level4, canevas Y" },
    fovDeg: { value: 60, source: "level4, caméra Z" },
  };

  it("garde la taille du mesh, la distance et le champ, avec leur preuve", () => {
    const scene = parseFoilScene({ mesh: { size }, camera });
    expect(scene?.mesh.size).toEqual(size);
    expect(scene?.camera).toEqual(camera);
    expect(cardViewpoint(scene)).toEqual({
      width: 6.4,
      height: 8.9,
      eyeDistance: 12.6,
    });
  });

  it("laisse à null ce qui manque ou n'a pas de sens", () => {
    const empty = { value: null, source: null };
    expect(parseFoilScene({})?.camera).toEqual({
      distance: empty,
      fovDeg: empty,
    });
    for (const value of [0, -1, "12", null]) {
      expect(
        parseFoilScene({ camera: { distance: { value, source: "x" } } })?.camera
          .distance,
      ).toEqual(empty);
    }
    for (const value of [0, 180, "60"]) {
      expect(
        parseFoilScene({ camera: { fovDeg: { value, source: "x" } } })?.camera
          .fovDeg,
      ).toEqual(empty);
    }
    expect(
      parseFoilScene({ mesh: { size: { value: { width: 6 }, source: "x" } } })
        ?.mesh.size,
    ).toEqual(empty);
  });

  it("une distance n'a de sens qu'avec la taille du mesh : l'une sans l'autre, rien", () => {
    expect(cardViewpoint(parseFoilScene({ camera }))).toBeNull();
    expect(cardViewpoint(parseFoilScene({ mesh: { size } }))).toBeNull();
    expect(cardViewpoint(undefined)).toBeNull();
  });
});

describe("meshUvTransform", () => {
  it("vaut l'identité sans scène ou sans rectangle attesté", () => {
    expect(meshUvTransform(undefined)).toEqual([0, 0, 1, 1]);
    expect(meshUvTransform(parseFoilScene({ version: 1 }))).toEqual([
      0, 0, 1, 1,
    ]);
  });

  it("porte le quad sur le rectangle du mesh (décalage, étendue)", () => {
    const scene = parseFoilScene({
      mesh: { uvRect: { value: RECT, source: "x" } },
    });
    const [ox, oy, sx, sy] = meshUvTransform(scene);
    expect([ox, oy, sy]).toEqual([0.14, 0, 1]);
    expect(sx).toBeCloseTo(0.72, 10);
  });
});

describe("bloc de propriétés et globaux", () => {
  const scene = parseFoilScene({
    propertyBlock: {
      _Limit: { value: 0.7, source: "client.dll, Props::Default" },
      _Light: { value: [0, 0, -1, 0], source: "client.dll, Props::Default" },
      _PerCard: { value: null, source: null },
      _Broken: { value: "0.7", source: "x" },
      _BrokenVector: { value: [0, null, 1], source: "x" },
    },
    globals: {
      _Clock: {
        value: { speed: 1, wrap: 800 },
        source: "client.dll, Clock::Update",
      },
      _NoWrap: { value: { speed: 1, wrap: 0 }, source: "x" },
    },
  });

  it("garde chaque valeur attestée avec sa preuve", () => {
    expect(scene?.propertyBlock._Limit).toEqual({
      value: 0.7,
      source: "client.dll, Props::Default",
    });
    expect(propertyBlockValue(scene, "_Light")).toEqual([0, 0, -1, 0]);
    expect(scene?.globals._Clock?.value).toEqual({ speed: 1, wrap: 800 });
  });

  it("laisse à null une valeur absente ou illisible", () => {
    for (const name of ["_PerCard", "_Broken", "_BrokenVector", "_Absent"]) {
      expect(propertyBlockValue(scene, name), name).toBeNull();
    }
    expect(scene?.globals._NoWrap?.value).toBeNull();
    expect(propertyBlockValue(null, "_Limit")).toBeNull();
    expect(parseFoilScene({})).toMatchObject({
      propertyBlock: {},
      globals: {},
    });
  });

  it("replie le temps cumulé du client sur sa période", () => {
    expect(foilTimeAt({ speed: 1, wrap: 800 }, 10)).toBe(10);
    expect(foilTimeAt({ speed: 1, wrap: 800 }, 800)).toBe(0);
    expect(foilTimeAt({ speed: 0.5, wrap: 800 }, 1700)).toBe(50);
  });
});
