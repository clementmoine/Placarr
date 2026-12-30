import { describe, expect, it } from "vitest";

import {
  MOTIF_IDS,
  motifCardSvg,
  motifSide,
  motifSvg,
  svgUrl,
} from "./motifTile";

const COLORS = ["#fff", "#aaa"];

describe("motifs de foil", () => {
  it.each(MOTIF_IDS)("%s : toujours le même dessin, assez léger", (id) => {
    const svg = motifSvg(id, COLORS, "#000");
    expect(motifSvg(id, COLORS, "#000")).toBe(svg);
    expect(svg).not.toMatch(/NaN|undefined/);
    const url = svgUrl(motifCardSvg(id, COLORS, "#000"));
    expect(url.slice(5, -2)).not.toMatch(/["#<>]/);
    // Porté par le style de chaque carte.
    expect(url.length).toBeLessThan(40_000);
  });

  it("se répète sans raccord dans une texture large d'une carte", () => {
    for (const id of MOTIF_IDS) expect(500 % motifSide(id), id).toBe(0);
  });

  it("ne garde que les couleurs reçues", () => {
    const fills = motifSvg("emblems", COLORS, "#000").matchAll(
      /fill='([^']+)'/g,
    );
    expect(new Set([...fills].map(([, fill]) => fill))).toEqual(
      new Set([...COLORS, "#000"]),
    );
  });

  // Mesures prises sur des photos de vraies cartes (carte large de 500).
  const uses = (svg: string, shape: string) =>
    [
      ...svg.matchAll(
        new RegExp(
          `href='#${shape}'[^>]*translate\\(([-\\d.]+) ([-\\d.]+)\\)`,
          "g",
        ),
      ),
    ].map(([, x, y]) => [Number(x), Number(y)] as const);
  const width = (svg: string) => Number(/width='(\d+)'/.exec(svg)![1]);

  it("moulin : seize par largeur de carte, dix pales allumées par cinq", () => {
    const svg = motifSvg("pinwheels", COLORS, "#000");
    const columns = new Set(uses(svg, "a").map(([x]) => x));
    expect((columns.size * 500) / width(svg)).toBe(16);
    for (const shape of ["a", "b"]) {
      const d = new RegExp(`id='${shape}'[^>]* d='([^']+)'`).exec(svg)![1]!;
      expect(d.match(/M/g)).toHaveLength(5);
    }
  });

  it("symboles d'énergie : onze par rangée, droits, toujours dans le même ordre", () => {
    const svg = motifSvg("emblems", COLORS, "#000");
    expect(svg).not.toContain("rotate");
    const order = [
      "fist",
      "metal",
      "moon",
      "leaf",
      "flame",
      "drop",
      "star",
      "bolt",
      "eye",
    ];
    const row = [
      ...svg.matchAll(/href='#(\w+)'[^>]*translate\(([-\d.]+) 25\)/g),
    ]
      .filter(([, , x]) => Number(x) > 0 && Number(x) < 500)
      .map(([, shape]) => shape);
    expect(row).toEqual([...order, ...order].slice(0, 11));
  });

  it("feux d'artifice : de courts tirets, jamais de longs rayons", () => {
    const dashes = [
      ...motifSvg("bursts", COLORS, "#000").matchAll(/l(-?[\d.]+) (-?[\d.]+)/g),
    ].map(([, x, y]) => Math.hypot(Number(x), Number(y)));
    expect(dashes.length).toBeGreaterThan(700);
    expect(Math.max(...dashes)).toBeLessThan(10);
  });

  it("balles en relief : deux couleurs par balle", () => {
    const svg = motifSvg("ballsDeep", COLORS, "#000");
    expect(uses(svg, "top")).toEqual(uses(svg, "bottom"));
    expect(uses(svg, "top").length).toBeGreaterThan(8);
  });

  /** Tracés d'un motif : départ de chaque forme et largeur du trait. */
  const strokes = (svg: string) =>
    [
      ...svg.matchAll(
        /<path stroke='([^']+)' stroke-width='([\d.]+)'[^>]*d='([^']+)'/g,
      ),
    ].flatMap(([, color, size, d]) =>
      [...d!.matchAll(/M(-?[\d.]+) (-?[\d.]+)([hv])([\d.]+)/g)].map(
        ([, x, y, axis, length]) => ({
          color: color!,
          size: Number(size),
          x: Number(x),
          y: Number(y),
          axis,
          length: Number(length),
        }),
      ),
    );

  it("grosses paillettes : des disques d'un peu plus de 1 % de la carte, serrés", () => {
    const svg = motifSvg("bigGlitter", COLORS, "#000");
    const discs = strokes(svg);
    for (const { size } of discs) {
      expect(size / 500).toBeGreaterThan(0.011);
      expect(size / 500).toBeLessThan(0.016);
    }
    // Ils couvrent plus que la surface : aucun vide entre eux.
    const area = discs.length * Math.PI * (discs[0]!.size / 2) ** 2;
    expect(area / width(svg) ** 2).toBeGreaterThan(1.1);
  });

  it("disco : des points ovales en rangs droits, cent par largeur de carte", () => {
    const svg = motifSvg("disco", COLORS, "#000");
    const dots = strokes(svg);
    const columns = new Set(dots.map(({ x }) => x));
    const rows = new Set(dots.map(({ y }) => y));
    expect(dots).toHaveLength(columns.size * rows.size);
    const across = (columns.size * 500) / width(svg);
    expect(across).toBeGreaterThan(92);
    expect(across).toBeLessThan(104);
    // Plus hauts que larges.
    expect(rows.size).toBeLessThan(columns.size);
  });

  it("acid wash : quatre-vingts carrés par largeur, la même couleur par plages", () => {
    const svg = motifSvg("acidWash", COLORS, "#000");
    const runs = strokes(svg).filter(({ color }) => color !== "#000");
    const cell = Number(/scale\(([\d.]+)\)/.exec(svg)![1]);
    expect(width(svg)).toBe(500);
    expect(500 / cell).toBe(80);
    const cells = runs.reduce((sum, { length }) => sum + length, 0);
    expect(cells).toBe(80 * 80);
    expect(cells / runs.length).toBeGreaterThan(4);
    // Joints à peine visibles : pleins, ils font une grille noire sur la carte.
    const seams = /stroke='#000'[^>]*opacity='([\d.]+)'/.exec(svg);
    expect(Number(seams![1])).toBeLessThan(0.4);
  });

  it("sequin : des sequins percés d'un carré et des bâtonnets penchés du même côté", () => {
    const svg = motifSvg("sequins", COLORS, "#000");
    for (const shape of ["sequin", "frame", "stick", "chip"]) {
      expect(uses(svg, shape).length, shape).toBeGreaterThan(8);
    }
    const turns = [...svg.matchAll(/href='#stick'[^>]*rotate\((-?\d+)\)/g)].map(
      ([, turn]) => Number(turn),
    );
    expect(Math.max(...turns.map(Math.abs))).toBeLessThan(35);
  });
});
