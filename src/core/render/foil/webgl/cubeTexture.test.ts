import { describe, expect, it } from "vitest";

import { uploadCubeTexture } from "./cubeTexture";

function fakeGl() {
  const uploads: { face: number; level: number; format: string }[] = [];
  const gl = new Proxy({} as Record<string, unknown>, {
    get(_target, key: string) {
      if (key === "TEXTURE_CUBE_MAP_POSITIVE_X") return 0;
      if (/^[A-Z0-9_]+$/.test(key)) return key;
      if (key === "texImage2D") {
        return (face: number, level: number, format: string) =>
          uploads.push({ face, level, format });
      }
      return () => ({});
    },
  });
  return { gl: gl as unknown as WebGL2RenderingContext, uploads };
}

/** Deux niveaux (2×2 puis 1×1) livrés à partir du niveau 4. */
function cube(bytes = 12 + 6 * 4 * 4 + 6 * 4): ArrayBuffer {
  const data = new ArrayBuffer(bytes);
  new Uint32Array(data, 0, 3).set([2, 4, 2]);
  return data;
}

describe("uploadCubeTexture", () => {
  it("pose six faces par niveau et garde le rang du premier", () => {
    const { gl, uploads } = fakeGl();
    expect(uploadCubeTexture(gl, cube(), true)?.baseLevel).toBe(4);
    expect(uploads).toHaveLength(12);
    expect(uploads[6]).toEqual({ face: 0, level: 1, format: "SRGB8_ALPHA8" });
  });

  it("refuse un fichier tronqué plutôt que de rendre un reflet faux", () => {
    const { gl, uploads } = fakeGl();
    expect(uploadCubeTexture(gl, cube(60), false)).toBeNull();
    expect(uploads).toEqual([]);
  });
});
