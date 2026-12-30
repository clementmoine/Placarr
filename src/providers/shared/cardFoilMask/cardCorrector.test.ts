import type { InferenceSession, Tensor } from "onnxruntime-node";
import { expect, it } from "vitest";

import { correctSubject } from "./cardCorrector";
import { MASK_FRAME, type PixelBox } from "./foilMask";

const { width, height } = MASK_FRAME;
const window: PixelBox = [100, 200, 300, 400];

/** Modèle qui répond son indice, atténué : de quoi suivre où il a été posé. */
function echo(gain: number) {
  const seen: { image?: Tensor; hint?: Tensor } = {};
  const session = {
    run: async (inputs: { image: Tensor; hint: Tensor }) => {
      Object.assign(seen, inputs);
      const hint = inputs.hint.data as Float32Array;
      return { subject: { data: hint.map((value) => value * gain) } };
    },
  } as unknown as InferenceSession;
  return { seen, session };
}

it("montre la carte entière et pose la première silhouette à sa place", async () => {
  const { seen, session } = echo(1);
  // Moitié gauche de la fenêtre.
  const subject = Uint8Array.from({ length: 200 * 200 }, (_, i) =>
    i % 200 < 100 ? 255 : 0,
  );
  const card = Buffer.alloc(width * height * 3, 255);
  const fixed = await correctSubject(session, card, subject, window);

  expect(seen.image!.dims).toEqual([1, 3, 1024, 736]);
  expect(seen.hint!.dims).toEqual([1, 1, 1024, 736]);
  expect((seen.image!.data as Float32Array)[0]).toBeCloseTo(1);
  const at = (x: number, y: number) =>
    (seen.hint!.data as Float32Array)[
      Math.round((y / height) * 1024) * 736 + Math.round((x / width) * 736)
    ];
  expect([at(150, 300), at(250, 300), at(150, 100)]).toEqual([1, 0, 0]);

  expect(fixed).toHaveLength(200 * 200);
  const row = 100 * 200;
  expect([fixed[row + 50], fixed[row + 150]]).toEqual([255, 0]);
});

it("retire un symbole de coin pris avec le personnage, pas un détail du dessin", async () => {
  const whole: PixelBox = [0, 0, width, height];
  const subject = new Uint8Array(width * height);
  const paint = (x: number, y: number, size: number) => {
    for (let j = y; j < y + size; j += 1) {
      subject.fill(255, j * width + x, j * width + x + size);
    }
  };
  paint(200, 300, 250);
  paint(20, 20, 40);
  paint(130, 400, 40);
  const card = Buffer.alloc(width * height * 3);
  const fixed = await correctSubject(echo(1).session, card, subject, whole);
  const at = (x: number, y: number) => fixed[y * width + x];
  expect([at(300, 400), at(40, 40), at(150, 420)]).toEqual([255, 0, 255]);
});

it("tranche là où le modèle hésite", async () => {
  const subject = new Uint8Array(200 * 200).fill(255);
  const card = Buffer.alloc(width * height * 3);
  const middle = 100 * 200 + 100;
  const read = async (gain: number) =>
    (await correctSubject(echo(gain).session, card, subject, window))[middle];
  expect(await read(0.9)).toBe(255);
  expect(await read(0.1)).toBe(0);
});
