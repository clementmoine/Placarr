import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { FoilMaterial } from "../types";

vi.mock("@/core/render/foil/cache", () => ({
  fetchFragmentSource: async () => "void main() {}",
  fetchImageBitmap: async () => null,
}));

import { resetFoilClock } from "../clock";
import { parseFoilScene } from "../scene";
import { createWebglFoilRenderer } from "./renderer";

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
          size: 1,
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
    expect(uniforms.u_CardLean).toBeDefined();
    return TIME_UNIFORMS.map((name) => [...uniforms[name]!]);
  };
  const rest = timeAt(0, 0);
  const leanAtRest = uniforms.u_CardLean;

  expect(rest[0]).toEqual([0.5, 10, 20, 30]);
  expect(timeAt(1, 1)).toEqual(rest);
  expect(timeAt(-1, -1)).toEqual(rest);
  // L'inclinaison agit toujours : par la géométrie, pas par l'horloge.
  expect(uniforms.u_CardLean).not.toEqual(leanAtRest);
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
