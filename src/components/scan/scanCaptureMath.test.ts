import { describe, expect, it } from "vitest";

import {
  aabbSafeForIdentifyCrop,
  artKeyOf,
  distanceToScore,
  identifyCropRect,
} from "./scanCaptureMath";

describe("distanceToScore", () => {
  it("convertit une distance d'empreinte (dHash) en score de 0 à 1", () => {
    expect(distanceToScore(0)).toBe(1);
    expect(distanceToScore(14)).toBeCloseTo(0.5);
    expect(distanceToScore(40)).toBe(0);
  });

  it("lit une distance d'embedding sur son propre plafond", () => {
    expect(distanceToScore(0, "embed")).toBe(1);
    expect(distanceToScore(250, "embed")).toBeCloseTo(0.5);
    expect(distanceToScore(900, "embed")).toBe(0);
  });
});

describe("artKeyOf", () => {
  it("garde la partie d'illustration d'une clé de tirage", () => {
    expect(artKeyOf("op01-001/fr/foil")).toBe("op01-001");
    expect(artKeyOf("op01-001#2")).toBe("op01-001");
    expect(artKeyOf("op01-001")).toBe("op01-001");
  });
});

describe("aabbSafeForIdentifyCrop", () => {
  const video = { w: 1280, h: 720 };

  it("accepte une fenêtre en forme de carte", () => {
    expect(
      aabbSafeForIdentifyCrop(
        { left: 500, top: 100, width: 300, height: 420 },
        video.w,
        video.h,
      ),
    ).toBe(true);
  });

  it("refuse une fenêtre trop petite, trop large ou couvrant l'image", () => {
    expect(
      aabbSafeForIdentifyCrop(
        { left: 0, top: 0, width: 50, height: 70 },
        video.w,
        video.h,
      ),
    ).toBe(false);
    expect(
      aabbSafeForIdentifyCrop(
        { left: 0, top: 0, width: 600, height: 300 },
        video.w,
        video.h,
      ),
    ).toBe(false);
    expect(
      aabbSafeForIdentifyCrop(
        { left: 0, top: 0, width: 520, height: 720 },
        1280 * 0.5,
        720,
      ),
    ).toBe(false);
  });
});

describe("identifyCropRect", () => {
  it("prend toute l'image sans fenêtre de carte sûre", () => {
    expect(identifyCropRect(null, 1280, 720)).toEqual({
      sx: 0,
      sy: 0,
      sw: 1280,
      sh: 720,
    });
  });

  it("recadre sur la carte avec une marge de 6 %, dans l'image", () => {
    expect(
      identifyCropRect(
        { left: 500, top: 100, width: 300, height: 420 },
        1280,
        720,
      ),
    ).toEqual({ sx: 482, sy: 74, sw: 336, sh: 472 });
  });

  it("borne le recadrage aux bords de l'image", () => {
    const rect = identifyCropRect(
      { left: 0, top: 300, width: 300, height: 420 },
      1280,
      720,
    );
    expect(rect.sx).toBe(0);
    expect(rect.sy + rect.sh).toBeLessThanOrEqual(720);
  });
});
