import { afterEach, describe, expect, it, vi } from "vitest";

import {
  frameCanvas,
  releaseCanvas,
  resetFrameCanvasesForTests,
} from "./frameCanvas";

afterEach(() => {
  resetFrameCanvasesForTests();
  vi.unstubAllGlobals();
});

function stubDocument() {
  const created: Array<{ width: number; height: number }> = [];
  vi.stubGlobal("document", {
    createElement: () => {
      const canvas = {
        width: 300,
        height: 150,
        getContext: () => ({ canvas }),
      };
      created.push(canvas);
      return canvas;
    },
  });
  return created;
}

describe("frameCanvas", () => {
  it("réutilise un seul canvas par usage, d'une image à l'autre", () => {
    // Relevé iPhone du 11 décembre : un canvas neuf par image s'accumulait
    // jusqu'au passage du ramasse-miettes, et iOS tuait la page.
    const created = stubDocument();
    const first = frameCanvas("quad", 320, 180);
    const second = frameCanvas("quad", 320, 180);
    expect(created).toHaveLength(1);
    expect(second?.canvas).toBe(first?.canvas);
    expect(first?.canvas).toMatchObject({ width: 320, height: 180 });
  });

  it("garde un canvas distinct par usage et suit la taille demandée", () => {
    const created = stubDocument();
    frameCanvas("quad", 320, 180);
    const roi = frameCanvas("roi", 96, 96);
    const resized = frameCanvas("quad", 180, 320);
    expect(created).toHaveLength(2);
    expect(roi?.canvas).toMatchObject({ width: 96, height: 96 });
    expect(resized?.canvas).toMatchObject({ width: 180, height: 320 });
  });

  it("rend null hors navigateur", () => {
    expect(frameCanvas("quad", 10, 10)).toBeNull();
  });
});

describe("releaseCanvas", () => {
  it("vide un canvas jetable pour que Safari rende sa mémoire tout de suite", () => {
    const canvas = { width: 1280, height: 720 } as HTMLCanvasElement;
    releaseCanvas(canvas);
    expect(canvas).toMatchObject({ width: 0, height: 0 });
    expect(() => releaseCanvas(null)).not.toThrow();
  });
});
