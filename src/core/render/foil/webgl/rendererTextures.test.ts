/** Réglages et niveaux de mip des textures du client, sur un GL factice. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { FoilMaterial, FoilTextureBinding } from "../types";

vi.mock("@/core/render/foil/cache", () => ({
  fetchFragmentSource: async () => "void main() {}",
  fetchImageBitmap: async (url: string) => {
    if (url.includes("absente")) throw new Error("404");
    return { width: 256, height: 128 };
  },
  fetchArrayBuffer: async () => new ArrayBuffer(4096),
}));
vi.mock("@/core/render/foil/capabilities", async (original) => ({
  ...(await original<typeof import("../capabilities")>()),
  getFoilCapabilities: () => ({
    supportsAstc: false,
    supportsS3tc: true,
    supportsS3tcSrgb: true,
  }),
  s3tcFormatConstant: () => 1,
}));

import { createWebglFoilRenderer } from "./renderer";

type Call = { name: string; args: unknown[] };

function fakeGl(samplers: Record<string, "SAMPLER_2D" | "SAMPLER_2D_ARRAY">) {
  const calls: Call[] = [];
  const names = Object.keys(samplers);
  const gl = new Proxy({} as Record<string, unknown>, {
    get(_target, key: string) {
      if (/^[A-Z0-9_]+$/.test(key)) return key;
      return (...args: unknown[]) => {
        calls.push({ name: key, args });
        if (key === "isContextLost") return false;
        if (key === "getError") return "NO_ERROR";
        if (key === "getParameter") return 4;
        if (key === "getExtension") {
          return {
            TEXTURE_MAX_ANISOTROPY_EXT: "ANISO",
            MAX_TEXTURE_MAX_ANISOTROPY_EXT: "MAX_ANISO",
          };
        }
        if (key === "getUniformLocation") return { name: args[1] };
        if (key === "getShaderParameter") return true;
        if (key === "getProgramParameter") {
          return args[1] === "ACTIVE_UNIFORMS" ? names.length : true;
        }
        if (key === "getActiveUniform") {
          const name = names[args[1] as number]!;
          return { name, type: samplers[name], size: 1 };
        }
        return /^create/.test(key) ? {} : null;
      };
    },
  });
  const of = (name: string) =>
    calls.filter((call) => call.name === name).map((call) => call.args);
  return { gl, of };
}

async function load(
  binding: FoilTextureBinding | undefined,
  extra: Partial<FoilMaterial> = {},
  kind: "SAMPLER_2D" | "SAMPLER_2D_ARRAY" = "SAMPLER_2D",
) {
  const { gl, of } = fakeGl({ _Tex: kind });
  const renderer = createWebglFoilRenderer(
    { getContext: () => gl, width: 1, height: 1 } as never,
    {
      graph: "g",
      fragment: "g.frag",
      keywords: [],
      floats: {},
      colors: {},
      textures: binding ? { _Tex: binding } : {},
      ...extra,
    },
    { artUrl: "" } as never,
    "",
  );
  await renderer.ready;
  return of;
}

beforeEach(() => {
  vi.stubGlobal("requestAnimationFrame", () => 1);
  vi.stubGlobal("cancelAnimationFrame", () => {});
  vi.stubGlobal("document", {
    visibilityState: "visible",
    addEventListener() {},
    removeEventListener() {},
    createElement: () => ({
      getContext: () => ({ fillRect() {}, drawImage() {} }),
    }),
  });
});
afterEach(() => vi.unstubAllGlobals());

it("téléverse chaque niveau d'une texture compressée, sans en fabriquer", async () => {
  const of = await load({
    file: "motif.webp",
    mipmaps: true,
    s3tc: {
      file: "motif.dxt1",
      width: 16,
      height: 8,
      format: "COMPRESSED_RGBA_S3TC_DXT1_EXT",
      levels: 3,
    },
  });
  const levels = of("compressedTexImage2D").map((args) => [
    args[1],
    args[3],
    args[4],
    (args[6] as Uint8Array).byteLength,
    (args[6] as Uint8Array).byteOffset,
  ]);
  expect(levels).toEqual([
    [0, 16, 8, 64, 0],
    [1, 8, 4, 16, 64],
    [2, 4, 2, 8, 80],
  ]);
  expect(of("texParameteri")).toContainEqual([
    "TEXTURE_2D",
    "TEXTURE_MAX_LEVEL",
    2,
  ]);
  expect(of("texParameteri")).toContainEqual([
    "TEXTURE_2D",
    "TEXTURE_MIN_FILTER",
    "LINEAR_MIPMAP_NEAREST",
  ]);
  expect(of("generateMipmap")).toEqual([]);
});

it("une texture compressée d'un seul niveau se lit sans mips", async () => {
  const of = await load({
    file: "motif.webp",
    mipmaps: true,
    s3tc: {
      file: "motif.dxt1",
      width: 16,
      height: 8,
      format: "COMPRESSED_RGBA_S3TC_DXT1_EXT",
    },
  });
  expect(of("compressedTexImage2D")).toHaveLength(1);
  expect(of("texParameteri")).toContainEqual([
    "TEXTURE_2D",
    "TEXTURE_MIN_FILTER",
    "LINEAR",
  ]);
});

it("applique l'anisotropie du client, bornée à ce que le GPU offre", async () => {
  const eight = await load({ file: "motif.webp", aniso: 8 });
  expect(eight("texParameterf")).toEqual([["TEXTURE_2D", "ANISO", 4]]);
  const one = await load({ file: "motif.webp", aniso: 1 });
  expect(one("texParameterf")).toEqual([]);
});

it("un slot vide prend la couleur que le shader déclare", async () => {
  const of = await load(undefined, {
    shaderDefaults: {
      source: "x",
      textures: { _Tex: "black" },
      floats: {},
      colors: {},
    },
  });
  expect([...(of("texImage2D")[0]![8] as Uint8Array)]).toEqual([0, 0, 0, 255]);
});

it("donne la taille des textures chargées au fragment qui la lit", async () => {
  const of = await load({ file: "motif.webp" });
  expect(of("uniform4f")).toContainEqual([
    { name: "_Tex_TexelSize" },
    1 / 256,
    1 / 128,
    256,
    128,
  ]);
});

it("un tableau garde ses autres tranches quand un fichier manque", async () => {
  const of = await load(
    { arrayLayers: [{ file: "a.webp" }, {}, { file: "absente.webp" }] },
    {},
    "SAMPLER_2D_ARRAY",
  );
  expect(of("texStorage3D")[0]!.slice(1)).toEqual([1, "RGBA8", 256, 128, 3]);
  expect(of("texSubImage3D").map((args) => args[4])).toEqual([0, 1, 2]);
});
