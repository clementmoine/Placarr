import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { FoilMaterial } from "../types";

vi.mock("@/core/render/foil/cache", () => ({
  fetchFragmentSource: async () => "void main() {}",
  fetchImageBitmap: async () => null,
}));

import { resetFoilClock } from "../clock";
import { createWebglFoilRenderer } from "./renderer";

const TIME_UNIFORMS = ["_Time", "_SinTime", "_CosTime", "_FoilSeconds"];

/** GL factice : retient la dernière valeur de chaque uniforme posé par `draw`. */
function fakeGl() {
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
          what === "ACTIVE_UNIFORMS" ? 0 : true;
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
    timeFloats: ["_FoilSeconds"],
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
