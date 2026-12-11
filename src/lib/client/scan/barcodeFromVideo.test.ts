import { afterEach, describe, expect, it, vi } from "vitest";

import {
  barcodeTickMs,
  ZXING_MAX_EDGE,
  zxingFrameSize,
  detectBarcodeFromImage,
  detectBarcodeFromVideo,
  detectBarcodeHitFromVideo,
  isBarcodeDetectorSupported,
  resetBarcodeDetectorForTests,
} from "./barcodeFromVideo";

afterEach(() => {
  resetBarcodeDetectorForTests();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("isBarcodeDetectorSupported", () => {
  it("is true in a browser-like env (native or ZXing ponyfill)", () => {
    expect(isBarcodeDetectorSupported()).toBe(true);
  });
});

describe("detectBarcodeFromVideo", () => {
  it("returns null when the video has no dimensions yet", async () => {
    const video = { videoWidth: 0, videoHeight: 0 } as HTMLVideoElement;
    await expect(detectBarcodeFromVideo(video)).resolves.toBeNull();
  });

  it("returns the first native detector hit when available", async () => {
    const detect = vi.fn(async () => [{ rawValue: " 3323036008855 " }]);
    class FakeDetector {
      detect = detect;
    }
    vi.stubGlobal("BarcodeDetector", FakeDetector);

    const video = { videoWidth: 640, videoHeight: 480 } as HTMLVideoElement;
    await expect(detectBarcodeFromVideo(video)).resolves.toBe("3323036008855");
    expect(detect).toHaveBeenCalledWith(video);
  });

  it("returns null when the detector finds nothing", async () => {
    class EmptyDetector {
      detect = async () => [];
    }
    vi.stubGlobal("BarcodeDetector", EmptyDetector);

    const video = { videoWidth: 640, videoHeight: 480 } as HTMLVideoElement;
    await expect(detectBarcodeFromVideo(video)).resolves.toBeNull();
  });
});

describe("detectBarcodeHitFromVideo", () => {
  it("includes boundingBox when the detector provides one", async () => {
    class BoxedDetector {
      detect = async () => [
        {
          rawValue: "5901234123457",
          boundingBox: { x: 10, y: 20, width: 200, height: 80 },
        },
      ];
    }
    vi.stubGlobal("BarcodeDetector", BoxedDetector);

    const video = { videoWidth: 640, videoHeight: 480 } as HTMLVideoElement;
    await expect(detectBarcodeHitFromVideo(video)).resolves.toEqual({
      value: "5901234123457",
      box: { x: 10, y: 20, width: 200, height: 80 },
    });
  });
});

describe("detectBarcodeFromImage", () => {
  it("lit le code-barres d'une photo prise sans caméra en direct", async () => {
    const detect = vi.fn(async () => [{ rawValue: " 3700664512345 " }]);
    class FakeDetector {
      detect = detect;
    }
    vi.stubGlobal("BarcodeDetector", FakeDetector);
    const bitmap = { width: 1200, height: 900, close: vi.fn() };
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async () => bitmap),
    );

    const photo = new Blob(["jpeg"], { type: "image/jpeg" });
    await expect(detectBarcodeFromImage(photo)).resolves.toBe("3700664512345");
    expect(detect).toHaveBeenCalledWith(bitmap);
    expect(bitmap.close).toHaveBeenCalled();
  });

  it("rend null quand la photo n'a pas de code-barres lisible", async () => {
    class EmptyDetector {
      detect = async () => [];
    }
    vi.stubGlobal("BarcodeDetector", EmptyDetector);
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async () => ({ width: 10, height: 10, close: () => {} })),
    );

    await expect(
      detectBarcodeFromImage(new Blob(["x"], { type: "image/png" })),
    ).resolves.toBeNull();
  });

  it("rend null quand l'image ne se décode pas", async () => {
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async () => {
        throw new Error("bad image");
      }),
    );

    await expect(
      detectBarcodeFromImage(new Blob(["x"], { type: "image/png" })),
    ).resolves.toBeNull();
  });
});

describe("zxingFrameSize", () => {
  it("réduit une image caméra pleine taille au grand côté plafonné", () => {
    // Relevé iPhone du 11 décembre : copier 1080 × 1920 huit fois par
    // seconde jetait ~45 Mo/s au ramasse-miettes, et iOS tuait la page.
    expect(zxingFrameSize(1080, 1920)).toEqual({
      width: 540,
      height: ZXING_MAX_EDGE,
      scale: 0.5,
    });
    expect(zxingFrameSize(1920, 1080)).toEqual({
      width: ZXING_MAX_EDGE,
      height: 540,
      scale: 0.5,
    });
  });

  it("garde une image déjà petite", () => {
    expect(zxingFrameSize(640, 480)).toEqual({
      width: 640,
      height: 480,
      scale: 1,
    });
  });
});

describe("barcodeTickMs", () => {
  it("garde 8 lectures/s avec le détecteur natif, en fait 5 avec ZXing", () => {
    expect(barcodeTickMs("native")).toBe(125);
    expect(barcodeTickMs("none")).toBe(125);
    expect(barcodeTickMs("zxing")).toBe(200);
  });
});
