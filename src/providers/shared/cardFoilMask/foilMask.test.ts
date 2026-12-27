import { expect, it } from "vitest";

import {
  foilMask,
  isClearSubject,
  MASK_FRAME,
  maskAgreement,
  type MaskLayout,
  needsSubject,
} from "./foilMask";

const WINDOW = [100, 100, 300, 300] as const;
const at = (mask: Uint8Array, x: number, y: number) =>
  mask[y * MASK_FRAME.width + x];
/** Sujet : le carré haut gauche de l'illustration. */
const subject = Uint8Array.from({ length: 200 * 200 }, (_, i) =>
  i % 200 < 50 && i < 50 * 200 ? 255 : 0,
);
const draw = (over: Partial<MaskLayout> = {}) =>
  foilMask({ window: WINDOW, ...over }, subject);

it("fait briller le décor, pas le sujet ni le reste de la carte", () => {
  const mask = draw();
  expect(mask).toHaveLength(MASK_FRAME.width * MASK_FRAME.height);
  expect([at(mask, 120, 120), at(mask, 200, 200), at(mask, 50, 50)]).toEqual([
    0, 255, 0,
  ]);
});

it("inverse le détourage quand c'est le sujet qui brille", () => {
  const mask = draw({ zone: "subject" });
  expect([at(mask, 120, 120), at(mask, 200, 200)]).toEqual([255, 0]);
});

it("laisse mat ce qui est imprimé par-dessus l'illustration", () => {
  const mask = draw({
    matte: { boxes: [[250, 100, 300, 120]], ellipses: [[290, 290, 10, 10]] },
  });
  expect([at(mask, 260, 110), at(mask, 290, 290), at(mask, 200, 200)]).toEqual([
    0, 0, 255,
  ]);
});

it("ajoute le bord brillant", () => {
  const mask = draw({ frame: [10, 10, 10, 10] });
  expect([at(mask, 5, 400), at(mask, 50, 400)]).toEqual([255, 0]);
});

it("fait briller tout le corps sans détourage", () => {
  const body: MaskLayout = {
    window: WINDOW,
    zone: "body",
    frame: [10, 10, 10, 10],
  };
  expect([needsSubject(body), needsSubject({ window: WINDOW })]).toEqual([
    false,
    true,
  ]);
  const mask = foilMask(body);
  expect([at(mask, 50, 400), at(mask, 200, 200), at(mask, 5, 400)]).toEqual([
    255, 0, 0,
  ]);
});

it("refuse un détourage vide, trop large, hésitant ou collé à un côté", () => {
  const width = 100;
  const clear = (lit: (x: number, y: number) => boolean, value = 255) =>
    isClearSubject(
      Uint8Array.from({ length: width * 60 }, (_, i) =>
        lit(i % width, Math.floor(i / width)) ? value : 0,
      ),
      width,
    );
  const middle = (x: number) => x >= 20 && x < 60;
  expect(clear(middle)).toBe(true);
  expect(clear(() => false)).toBe(false);
  expect(clear((x) => x >= 5 && x < 95)).toBe(false);
  expect(clear(middle, 150)).toBe(false);
  expect(clear((x) => x < 40)).toBe(false);
  expect(clear((x) => x >= 60)).toBe(false);
  // Une queue ou une aile qui sort du cadre ne couvre pas tout le côté.
  expect(clear((x, y) => middle(x) || (x < 20 && y < 50))).toBe(true);
});

it("mesure l'accord avec un masque officiel dans l'illustration seule", () => {
  const { width, height } = MASK_FRAME;
  const mask = new Uint8Array(width * height).fill(255);
  const official = Uint8Array.from(mask, (_, i) => (i % width < 200 ? 200 : 0));
  expect(maskAgreement(mask, official, [100, 100, 300, 200])).toBe(0.5);
  expect(maskAgreement(mask, official, [100, 100, 200, 200])).toBe(1);
});
