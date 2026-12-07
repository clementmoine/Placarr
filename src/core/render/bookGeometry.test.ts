import { describe, expect, it } from "vitest";

import {
  BOOK_DEFAULT_DEPTH_RATIO,
  bookCoverOpenAngle,
  bookDepthRatio,
  bookOpenShift,
  bookParts,
} from "./bookGeometry";

describe("bookDepthRatio", () => {
  it("lit l'épaisseur sur la tranche quand une source la donne", () => {
    // Tranche de 30 × 600 px : un livre vingt fois plus haut qu'épais.
    expect(
      bookDepthRatio({ pageCount: 900, spine: { width: 30, height: 600 } }),
    ).toBeCloseTo(0.05, 3);
  });

  it("sinon la déduit du nombre de pages, plus épais avec plus de pages", () => {
    const manga = bookDepthRatio({ pageCount: 190 });
    const album = bookDepthRatio({ pageCount: 48 });
    const brick = bookDepthRatio({ pageCount: 600 });
    expect(album).toBeLessThan(manga);
    expect(manga).toBeLessThan(brick);
    // Un poche de 190 pages : environ un treizième de sa hauteur.
    expect(manga).toBeGreaterThan(0.06);
    expect(manga).toBeLessThan(0.1);
  });

  it("reste dans des bornes lisibles", () => {
    expect(bookDepthRatio({ pageCount: 4 })).toBeGreaterThanOrEqual(0.02);
    expect(bookDepthRatio({ pageCount: 5000 })).toBeLessThanOrEqual(0.3);
    expect(
      bookDepthRatio({ spine: { width: 400, height: 500 } }),
    ).toBeLessThanOrEqual(0.3);
  });

  it("sans tranche ni pages : une épaisseur par défaut", () => {
    expect(bookDepthRatio({})).toBe(BOOK_DEFAULT_DEPTH_RATIO);
    expect(bookDepthRatio({ pageCount: 0 })).toBe(BOOK_DEFAULT_DEPTH_RATIO);
    expect(bookDepthRatio({ spine: { width: 0, height: 0 } })).toBe(
      BOOK_DEFAULT_DEPTH_RATIO,
    );
  });
});

describe("bookParts", () => {
  it("place le bloc de pages en retrait des plats, sauf côté dos", () => {
    const parts = bookParts({ width: 200, height: 300, depth: 24 });
    expect(parts.board).toBeGreaterThan(0);
    expect(parts.board).toBeLessThan(24 / 4);
    expect(parts.pages.depth).toBeCloseTo(24 - 2 * parts.board, 6);
    expect(parts.pages.height).toBeLessThan(300);
    expect(parts.pages.width).toBeLessThan(200);
    // Le bloc touche le dos (à gauche) et rentre côté gouttière (à droite).
    expect(parts.pages.left).toBeCloseTo(-100, 6);
    expect(parts.pages.left + parts.pages.width).toBeLessThan(100);
    // Le mors (pliure du plat) est près du dos.
    expect(parts.hinge).toBeGreaterThan(0);
    expect(parts.hinge).toBeLessThan(200 * 0.1);
  });
});

describe("bookCoverOpenAngle", () => {
  it("fermé à l'arrêt et sans animation", () => {
    expect(bookCoverOpenAngle({ t: 0, amplitude: 1, hover: false })).toBe(0);
    expect(bookCoverOpenAngle({ t: 3, amplitude: 0, hover: false })).toBe(0);
  });

  it("s'entrouvre au repos, s'ouvre sur la page de garde au survol", () => {
    let breath = 0;
    for (let t = 0; t < 12; t += 0.25) {
      breath = Math.max(
        breath,
        bookCoverOpenAngle({ t, amplitude: 1, hover: false }),
      );
    }
    const hover = bookCoverOpenAngle({ t: 0, amplitude: 1, hover: true });
    expect(breath).toBeGreaterThan(4);
    expect(breath).toBeLessThan(hover);
    // Passé l'angle droit : la page de garde se voit de face.
    expect(hover).toBeGreaterThan(90);
    expect(hover).toBeLessThan(180);
  });
});

describe("bookOpenShift", () => {
  it("ne bouge pas un livre fermé, recentre un livre ouvert", () => {
    expect(bookOpenShift(0)).toBe(0);
    expect(bookOpenShift(9)).toBe(0);
    expect(bookOpenShift(110)).toBeGreaterThan(0.1);
    expect(bookOpenShift(110)).toBeLessThan(0.5);
  });
});
