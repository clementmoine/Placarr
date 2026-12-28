import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { FoilMaterial } from "../types";

vi.mock("@/core/render/foil/cache", () => ({
  fetchFragmentSource: async () => "void main() {}",
  fetchImageBitmap: async () => null,
}));

import { resetFoilClock } from "../clock";
import { parseFoilScene } from "../scene";
import { createWebglFoilRenderer, vertexSourceFor } from "./renderer";

const TIME_UNIFORMS = ["_Time", "_SinTime", "_CosTime", "_FoilSeconds"];

/**
 * GL factice : retient la dernière valeur de chaque uniforme posé.
 * `activeUniforms` : les uniformes que le fragment déclare et lit, des vec4
 * sauf ceux nommés dans `floats`.
 */
function fakeGl(activeUniforms: string[] = [], floats: string[] = []) {
  const uniforms: Record<string, number[]> = {};
  const gl = new Proxy({} as Record<string, unknown>, {
    get(_target, key: string) {
      if (/^[A-Z0-9_]+$/.test(key)) return key;
      if (key === "isContextLost") return () => false;
      if (key === "getUniformLocation") {
        return (_program: unknown, name: string) => ({ name });
      }
      if (key === "getProgramParameter") {
        return (_program: unknown, what: string) =>
          what === "ACTIVE_UNIFORMS" ? activeUniforms.length : true;
      }
      if (key === "getActiveUniform") {
        return (_program: unknown, index: number) => ({
          name: activeUniforms[index],
          type: floats.includes(activeUniforms[index]!)
            ? "FLOAT"
            : "FLOAT_VEC4",
          // Un tableau de vec4 (matrice) est un seul uniforme actif `nom[0]`.
          size: activeUniforms[index]!.endsWith("[0]") ? 4 : 1,
        });
      }
      if (key === "getShaderParameter") return () => true;
      if (/^create/.test(key)) return () => ({});
      if (/^uniform\d/.test(key)) {
        return (location: { name: string }, ...value: number[]) => {
          uniforms[location.name] = value;
        };
      }
      return () => null;
    },
  });
  return { gl, uniforms };
}

let frames: FrameRequestCallback[] = [];
let now = 0;

function tick() {
  const due = frames;
  frames = [];
  for (const frame of due) frame(now);
}

beforeEach(() => {
  frames = [];
  now = 1_000;
  resetFoilClock(() => now);
  vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) =>
    frames.push(frame),
  );
  vi.stubGlobal("cancelAnimationFrame", () => {});
  vi.stubGlobal("document", {
    visibilityState: "visible",
    hidden: false,
    addEventListener() {},
    removeEventListener() {},
  });
});

afterEach(() => {
  resetFoilClock();
  vi.unstubAllGlobals();
});

it("l'inclinaison ne décale pas le temps d'un fragment à couches mobiles", async () => {
  const { gl, uniforms } = fakeGl();
  const material: FoilMaterial = {
    graph: "Layers",
    fragment: "layers.frag",
    keywords: [],
    floats: { _EffectsLayer1MotionSpeed: 3 },
    colors: {},
    textures: {},
    scene: parseFoilScene({
      globals: {
        _FoilSeconds: { value: { speed: 1, wrap: 800 }, source: "x" },
      },
    }),
  };
  const renderer = createWebglFoilRenderer(
    { getContext: () => gl, width: 1, height: 1 } as never,
    material,
    { artUrl: "" } as never,
    "",
  );
  await renderer.ready;
  now = 11_000;

  const timeAt = (x: number, y: number) => {
    renderer.setTilt(x, y);
    tick();
    expect(uniforms.u_CardNormal).toBeDefined();
    return TIME_UNIFORMS.map((name) => [...uniforms[name]!]);
  };
  const rest = timeAt(0, 0);
  const normalAtRest = uniforms.u_CardNormal;

  expect(rest[0]).toEqual([0.5, 10, 20, 30]);
  expect(timeAt(1, 1)).toEqual(rest);
  expect(timeAt(-1, -1)).toEqual(rest);
  // L'inclinaison agit toujours : par la géométrie, pas par l'horloge.
  expect(uniforms.u_CardNormal).not.toEqual(normalAtRest);
  renderer.destroy();
});

it("la couleur de plaque d'une carte ne s'écrit que sur la propriété que le client écrit", async () => {
  const plate = [0.1, 0.2, 0.3, 1] as const;
  const light = [0.86, 0.94, 0.95, 1];
  const uniformsFor = async (colors: FoilMaterial["colors"]) => {
    const { gl, uniforms } = fakeGl(Object.keys(colors));
    const renderer = createWebglFoilRenderer(
      { getContext: () => gl, width: 1, height: 1 } as never,
      {
        graph: "Plate",
        fragment: "plate.frag",
        keywords: [],
        floats: {},
        colors,
        textures: {},
      },
      { artUrl: "", hotFoilColor: plate } as never,
      "",
    );
    await renderer.ready;
    renderer.destroy();
    return uniforms;
  };

  const metallic = await uniformsFor({
    _HotFoilColor: [0.2, 0.4, 0.2, 1],
    _VarnishLightColor: light,
  });
  expect(metallic._HotFoilColor).toEqual([...plate]);
  expect(metallic._VarnishLightColor).toEqual(light);

  // Fragment qui n'a pas la propriété : la lumière du vernis reste au matériau.
  const snow = await uniformsFor({ _VarnishLightColor: light });
  expect(snow._VarnishLightColor).toEqual(light);
});

it("le bloc de propriétés du client prime sur la fiche du matériau", async () => {
  const { gl, uniforms } = fakeGl(
    ["_Limit", "_PerCard", "_SheetOnly", "_LightDirection"],
    ["_Limit", "_PerCard", "_SheetOnly"],
  );
  const renderer = createWebglFoilRenderer(
    { getContext: () => gl, width: 1, height: 1 } as never,
    {
      graph: "Block",
      fragment: "block.frag",
      keywords: [],
      floats: { _Limit: 0.3, _PerCard: 1, _SheetOnly: 0.5 },
      colors: { _LightDirection: [0, 1, 0, 0] },
      textures: {},
      scene: parseFoilScene({
        propertyBlock: {
          _Limit: { value: 0.7, source: "x" },
          _PerCard: { value: null, source: null },
          _LightDirection: { value: [0, 0, -1, 0], source: "x" },
        },
      }),
    },
    { artUrl: "" } as never,
    "",
  );
  await renderer.ready;
  expect(uniforms._Limit).toEqual([0.7]);
  // Non attesté : la fiche, ou ce que la carte y a mis, reste.
  expect(uniforms._PerCard).toEqual([1]);
  expect(uniforms._SheetOnly).toEqual([0.5]);

  // La lumière du client est une constante du monde : le pointeur ne la
  // déplace pas.
  renderer.setTilt(1, -1);
  tick();
  expect(uniforms._LightDirection).toEqual([0, 0, -1, 0]);
  renderer.destroy();
});

it("le global de temps suit la loi du client, repli compris", async () => {
  const { gl, uniforms } = fakeGl();
  const renderer = createWebglFoilRenderer(
    { getContext: () => gl, width: 1, height: 1 } as never,
    {
      graph: "Clock",
      fragment: "clock.frag",
      keywords: [],
      floats: {},
      colors: {},
      textures: {},
      scene: parseFoilScene({
        globals: {
          _FoilSeconds: { value: { speed: 1, wrap: 800 }, source: "x" },
        },
      }),
    },
    { artUrl: "" } as never,
    "",
  );
  await renderer.ready;
  now = 1_000 + 805_000;
  tick();
  expect(uniforms._FoilSeconds).toEqual([5]);
  // Le temps d'Unity, lui, n'est pas replié.
  expect(uniforms._Time![1]).toBe(805);
  renderer.destroy();
});

const WORLD_TO_OBJECT = "hlslcc_mtx4x4unity_WorldToObject[0]";
const OBJECT_TO_WORLD = "hlslcc_mtx4x4unity_ObjectToWorld[0]";

/** Matrice (16 flottants, par colonnes) × vecteur. */
function transform(columns: number[], v: number[]): number[] {
  return [0, 1, 2].map(
    (row) =>
      columns[row]! * v[0]! +
      columns[4 + row]! * v[1]! +
      columns[8 + row]! * v[2]!,
  );
}

function poseMaterial(scene: unknown): FoilMaterial {
  return {
    graph: "Pose",
    fragment: "pose.frag",
    keywords: [],
    floats: {},
    colors: {},
    textures: {},
    scene: scene === undefined ? undefined : parseFoilScene(scene),
  };
}

const FACING_POSE = {
  pose: {
    rest: {
      value: { tangent: [1, 0, 0], bitangent: [0, 1, 0], normal: [0, 0, -1] },
      source: "x",
    },
  },
  propertyBlock: { _LightDirection: { value: [0, 0, -1, 0], source: "x" } },
};

it("pose déclarée : la carte pivote, les matrices objet ↔ monde suivent, la lumière reste", async () => {
  const { gl, uniforms } = fakeGl([
    WORLD_TO_OBJECT,
    OBJECT_TO_WORLD,
    "_LightDirection",
    "_WorldSpaceCameraPos",
  ]);
  const renderer = createWebglFoilRenderer(
    { getContext: () => gl, width: 1, height: 1 } as never,
    poseMaterial(FACING_POSE),
    { artUrl: "" } as never,
    "",
  );
  await renderer.ready;

  const frameAt = (x: number, y: number) => {
    renderer.setTilt(x, y);
    tick();
    return {
      normal: [...uniforms.u_CardNormal!],
      tangent: [...uniforms.u_CardTangent!],
      worldToObject: [...(uniforms[WORLD_TO_OBJECT]![0] as never as number[])],
      objectToWorld: [...(uniforms[OBJECT_TO_WORLD]![0] as never as number[])],
      objectNormal: [...uniforms.u_ObjectNormal!],
      camera: [...uniforms._WorldSpaceCameraPos!],
      light: [...uniforms._LightDirection!],
    };
  };
  const close = (actual: number[], expected: number[]) =>
    actual.forEach((value, i) => expect(value).toBeCloseTo(expected[i]!, 5));

  const rest = frameAt(0, 0);
  // Au repos la face regarde la lumière du client : même repère.
  close(rest.normal, [0, 0, -1]);
  close(rest.normal, rest.light.slice(0, 3));

  const tipped = frameAt(1, -0.5);
  expect(tipped.normal).not.toEqual(rest.normal);
  // Matrices cohérentes avec l'inclinaison : la normale monde revient sur
  // l'axe Z de l'objet, la tangente sur son axe X.
  close(transform(tipped.worldToObject, tipped.normal), [0, 0, 1]);
  close(transform(tipped.worldToObject, tipped.tangent), [1, 0, 0]);
  close(transform(tipped.objectToWorld, [0, 0, 1]), tipped.normal);
  close(tipped.objectNormal, [0, 0, 1]);
  // Lumière et caméra sont des constantes du monde.
  expect(tipped.light).toEqual(rest.light);
  expect(tipped.camera).toEqual(rest.camera);
  renderer.destroy();
});

it("sans pose déclarée : la pose neutre du moteur, matrices à l'identité", async () => {
  const { gl, uniforms } = fakeGl([
    WORLD_TO_OBJECT,
    OBJECT_TO_WORLD,
    "_WorldSpaceCameraPos",
  ]);
  const renderer = createWebglFoilRenderer(
    { getContext: () => gl, width: 1, height: 1 } as never,
    poseMaterial(undefined),
    { artUrl: "" } as never,
    "",
  );
  await renderer.ready;
  renderer.setTilt(0, 0);
  tick();
  const close = (actual: number[] | undefined, expected: number[]) =>
    expected.forEach((value, i) => expect(actual![i]).toBeCloseTo(value, 6));
  close(uniforms.u_CardNormal, [0, 1, 0]);
  close(uniforms.u_CardTangent, [1, 0, 0]);
  close(uniforms.u_CardBitangent, [0, 0, 1]);
  close(uniforms._WorldSpaceCameraPos, [0, 1.7, 1.3]);

  renderer.setTilt(1, 1);
  tick();
  const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  expect(uniforms[WORLD_TO_OBJECT]![0]).toEqual(identity);
  expect(uniforms[OBJECT_TO_WORLD]![0]).toEqual(identity);
  expect(uniforms.u_CardNormal![0]).toBeGreaterThan(0);
  expect(uniforms.u_ObjectNormal).toEqual(uniforms.u_CardNormal);
  renderer.destroy();
});

it("un axe de lumière dans la fiche ne penche plus la carte au repos", async () => {
  const { gl, uniforms } = fakeGl(["_LightDirection"]);
  const renderer = createWebglFoilRenderer(
    { getContext: () => gl, width: 1, height: 1 } as never,
    { ...poseMaterial(undefined), colors: { _LightDirection: [0, 0, 1, 0] } },
    { artUrl: "" } as never,
    "",
  );
  await renderer.ready;
  renderer.setTilt(0, 0);
  tick();
  [0, 1, 0].forEach((value, i) =>
    expect(uniforms.u_CardNormal![i]).toBeCloseTo(value, 6),
  );
  renderer.destroy();
});

it("la phase et l'orientation suivent la loi de la scène, lissées", async () => {
  const { gl, uniforms } = fakeGl();
  const material: FoilMaterial = {
    graph: "Scroll",
    fragment: "tilt.frag",
    fragmentTime: "time.frag",
    keywords: [],
    floats: { _TimeFactor: 0.4 },
    colors: {},
    textures: {},
    scene: parseFoilScene({
      motion: {
        tiltPhase: {
          value: { rest: [1, 0], perRadian: 0.75, smoothTime: 0.1 },
          source: "x",
        },
        deviceRotation: {
          value: {
            uprightLimit: 0.7,
            smoothTime: 0.5,
            buckets: [
              { min: null, max: 0.6, degrees: 0 },
              { min: 0.4, max: null, degrees: 90 },
            ],
          },
          source: "x",
        },
      },
    }),
  };
  const renderer = createWebglFoilRenderer(
    { getContext: () => gl, width: 1, height: 1 } as never,
    material,
    { artUrl: "" } as never,
    "",
  );
  await renderer.ready;
  const run = (ms: number) => {
    for (const end = now + ms; now < end;) {
      tick();
      now += 16;
    }
  };

  renderer.setScrollMode("tilt");
  renderer.setLeanDegrees(0, 180 / Math.PI);
  tick();
  expect(uniforms._Tilt).toEqual([1, 0]);
  run(100);
  expect(uniforms._Tilt![0]).toBeGreaterThan(1.2);
  expect(uniforms._Tilt![0]).toBeLessThan(1.75);
  run(1500);
  expect(uniforms._Tilt![0]).toBeCloseTo(1.75, 3);
  expect(uniforms._Tilt![1]).toBeCloseTo(0);
  // Arrivée à sa cible, la carte ne redessine plus.
  expect(frames).toHaveLength(0);

  renderer.setDeviceGravity({ x: 1, z: 0 });
  run(200);
  const turning = uniforms._DeviceRotationDegrees![0]!;
  expect(turning).toBeGreaterThan(0);
  expect(turning).toBeLessThan(90);
  run(6000);
  expect(uniforms._DeviceRotationDegrees![0]).toBeCloseTo(90, 2);
  renderer.destroy();
});

it("un Shader Graph reçoit le temps, la vue et le sens d'URP", async () => {
  const { gl, uniforms } = fakeGl([
    "_TimeParameters",
    "hlslcc_mtx4x4unity_MatrixV[0]",
    "unity_WorldTransformParams",
  ]);
  const renderer = createWebglFoilRenderer(
    { getContext: () => gl, width: 1, height: 1 } as never,
    {
      graph: "Graph",
      fragment: "graph.frag",
      keywords: [],
      floats: {},
      colors: {},
      textures: {},
    },
    { artUrl: "" } as never,
    "",
  );
  await renderer.ready;
  now += 2_000;
  tick();
  const [seconds, sin, cos] = uniforms._TimeParameters!;
  expect(seconds).toBeGreaterThan(0);
  expect(sin).toBeCloseTo(Math.sin(seconds!), 6);
  expect(cos).toBeCloseTo(Math.cos(seconds!), 6);
  expect(uniforms.unity_WorldTransformParams).toEqual([0, 0, 0, 1]);
  const view = uniforms["hlslcc_mtx4x4unity_MatrixV[0]"]![0] as unknown;
  expect(view).toHaveLength(16);
  renderer.destroy();
});

it("le vertex suit la convention du fragment", () => {
  const graph = vertexSourceFor("in highp vec3 vs_INTERP3;");
  expect(graph.startsWith("#version 300 es\n#define GRAPH_VARYINGS\n")).toBe(
    true,
  );
  expect(vertexSourceFor("in highp vec4 vs_INTERP0;")).not.toContain(
    "#define GRAPH_VARYINGS",
  );
});
