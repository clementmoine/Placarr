import { describe, expect, it } from "vitest";

import { subjectShape, type WordMask } from "./subjectShape";

const SIDE = 600;
type Box = readonly [number, number, number, number];

/** `level` dans chaque boîte, 0 ailleurs ; la dernière boîte l'emporte. */
function painted(...boxes: (readonly [Box, number])[]): Uint8Array {
  const mask = new Uint8Array(SIDE * SIDE);
  for (const [[left, top, right, bottom], level] of boxes) {
    for (let y = top; y < bottom; y += 1) {
      mask.fill(level, y * SIDE + left, y * SIDE + right);
    }
  }
  return mask;
}

const BODY: Box = [120, 120, 480, 480];
const word = (score: number, ...boxes: (readonly [Box, number])[]) =>
  ({ score, mask: painted(...boxes) }) satisfies WordMask;
const NOTHING = word(0);

async function litAt(
  subject: WordMask,
  held: WordMask,
  ...points: (readonly [number, number])[]
) {
  const shape = await subjectShape(subject, held, SIDE, SIDE);
  return points.map(([x, y]) => shape[y * SIDE + x]! >= 128);
}

describe("subjectShape", () => {
  it("garde le sujet et adoucit son bord", async () => {
    const shape = await subjectShape(
      word(0.9, [BODY, 255]),
      NOTHING,
      SIDE,
      SIDE,
    );
    expect(shape[300 * SIDE + 300]).toBe(255);
    expect(shape[30 * SIDE + 30]).toBe(0);
    const edge = shape[300 * SIDE + 120]!;
    expect(edge).toBeGreaterThan(100);
    expect(edge).toBeLessThan(255);
  });

  it("ne rend rien quand le modèle n'est pas sûr de son sujet", async () => {
    expect(await litAt(word(0.3, [BODY, 255]), NOTHING, [300, 300])).toEqual([
      false,
    ]);
  });

  it("accepte un objet moins sûr, demandé seul", async () => {
    const at = async (score: number) =>
      (await subjectShape(word(score, [BODY, 255]), null, SIDE, SIDE))[
        300 * SIDE + 300
      ];
    expect([await at(0.23), await at(0.1)]).toEqual([255, 0]);
  });

  it("ajoute l'objet tenu et referme la couture qui l'en sépare", async () => {
    const sword = word(0.8, [[482, 270, 585, 300], 255]);
    expect(
      await litAt(word(0.9, [BODY, 255]), sword, [540, 285], [481, 285]),
    ).toEqual([true, true]);
  });

  it("laisse un objet peu sûr, sauf là où le sujet hésite", async () => {
    const cloth: Box = [180, 300, 480, 420];
    const doubtful = word(0.3, [cloth, 255]);
    const elsewhere = word(0.3, [[495, 60, 585, 180], 255]);
    const torn = word(0.9, [BODY, 255], [cloth, 90]);
    expect(await litAt(torn, NOTHING, [330, 360])).toEqual([false]);
    expect(await litAt(torn, doubtful, [330, 360])).toEqual([true]);
    expect(await litAt(torn, elsewhere, [540, 120])).toEqual([false]);
  });

  it("retire les miettes et bouche les piqûres", async () => {
    const subject = word(
      0.9,
      [BODY, 255],
      [[300, 300, 305, 305], 0],
      [[30, 30, 42, 42], 255],
    );
    expect(await litAt(subject, NOTHING, [300, 300], [36, 36])).toEqual([
      true,
      false,
    ]);
  });
});
