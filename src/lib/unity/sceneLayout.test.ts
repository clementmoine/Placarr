import { describe, expect, it } from "vitest";

import {
  cardView,
  fitInParent,
  rectInParent,
  type RectNode,
} from "./sceneLayout";

/** Un rectangle étiré sur tout son parent, sans marge. */
function stretch(name: string, extra: Partial<RectNode> = {}): RectNode {
  return {
    name,
    anchorMin: [0, 0],
    anchorMax: [1, 1],
    anchoredPosition: [0, 0],
    sizeDelta: [0, 0],
    pivot: [0.5, 0.5],
    scale: [1, 1],
    z: 0,
    fitInParentAspect: null,
    ...extra,
  };
}

describe("fitInParent", () => {
  it("tient par la hauteur dans un parent large", () => {
    const [width, height] = fitInParent([2360, 843.7], 0.716);
    expect(height).toBeCloseTo(843.7);
    expect(width).toBeCloseTo(604.1, 1);
  });

  it("tient par la largeur dans un parent étroit", () => {
    expect(fitInParent([100, 1000], 0.5)).toEqual([100, 200]);
  });
});

describe("rectInParent", () => {
  it("retire les marges d'un rectangle étiré", () => {
    const placed = rectInParent(
      [2560, 1440],
      stretch("marges", {
        sizeDelta: [-200, -596.3],
        anchoredPosition: [0, 26.6],
      }),
    );
    expect(placed.size[0]).toBeCloseTo(2360);
    expect(placed.size[1]).toBeCloseTo(843.7);
    expect(placed.min[0]).toBeCloseTo(100);
    expect(placed.min[1]).toBeCloseTo(324.75);
  });

  it("place un rectangle de taille fixe par son pivot", () => {
    const placed = rectInParent([1000, 500], {
      ...stretch("fixe"),
      anchorMin: [0, 0.5],
      anchorMax: [0, 0.5],
      anchoredPosition: [-50, 0],
      sizeDelta: [200, 100],
      pivot: [1, 0.5],
    });
    expect(placed.size).toEqual([200, 100]);
    expect(placed.min).toEqual([-250, 200]);
  });
});

/**
 * Chaînes relevées dans un client posé sous `data/` le 2026-12-16 (canevas de
 * 2560×1440, carte de référence 6,4×8,8) : elles fixent le calcul, pas le
 * client.
 */
describe("cardView", () => {
  const canvas = [2560, 1440] as const;
  const cardSize = [6.4, 8.8] as const;

  it("mesure une carte d'inspection centrée, caméra à champ étroit", () => {
    const view = cardView({
      canvas,
      cardSize,
      fovDeg: 20,
      chain: [
        stretch("overlay"),
        stretch("menu"),
        stretch("extents", {
          sizeDelta: [-200, -596.3],
          anchoredPosition: [0, 26.6],
          z: -100,
        }),
        stretch("carte", { fitInParentAspect: 0.716 }),
      ],
    })!;
    expect(view.screenFraction).toBeCloseTo(0.577, 2);
    expect(view.distance).toBeCloseTo(4.8, 1);
    expect(view.offset[0]).toBeCloseTo(0, 3);
    expect(view.parked).toBe(false);
    expect(view.scaled).toBe(false);
  });

  it("rapproche la caméra quand son champ s'ouvre", () => {
    const chain = [stretch("carte", { fitInParentAspect: 0.716 })];
    const narrow = cardView({ canvas, cardSize, fovDeg: 20, chain })!;
    const wide = cardView({ canvas, cardSize, fovDeg: 60, chain })!;
    expect(wide.distance).toBeLessThan(narrow.distance);
    expect(wide.screenFraction).toBeCloseTo(narrow.screenFraction);
  });

  it("signale une interface rangée hors écran", () => {
    const view = cardView({
      canvas,
      cardSize,
      fovDeg: 60,
      chain: [
        stretch("rangée", { anchoredPosition: [6000, 4000] }),
        stretch("carte", { fitInParentAspect: 0.716 }),
      ],
    })!;
    expect(view.parked).toBe(true);
  });

  it("réduit la carte et le signale quand un rectangle porte une échelle", () => {
    const base = cardView({
      canvas,
      cardSize,
      fovDeg: 60,
      chain: [stretch("carte", { fitInParentAspect: 0.716 })],
    })!;
    const scaled = cardView({
      canvas,
      cardSize,
      fovDeg: 60,
      chain: [
        stretch("carte", { fitInParentAspect: 0.716, scale: [0.65, 0.65] }),
      ],
    })!;
    expect(scaled.scaled).toBe(true);
    expect(scaled.screenFraction).toBeCloseTo(base.screenFraction * 0.65);
    // Réduite autour de son pivot central : elle reste centrée.
    expect(scaled.offset[0]).toBeCloseTo(0, 3);
  });

  it("refuse une caméra sans champ", () => {
    expect(
      cardView({ canvas, cardSize, fovDeg: 0, chain: [stretch("carte")] }),
    ).toBeNull();
  });
});
