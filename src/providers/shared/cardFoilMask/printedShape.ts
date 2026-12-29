/**
 * Forme exacte de ce qui est imprimé sur une illustration : un titre, une
 * pastille, un cadre courbe. D'une carte à l'autre de la série, le dessin
 * change et l'impression reste ; ses contours se lisent donc au point près.
 * Calcul pur, images RVB brutes de taille `MASK_FRAME`.
 */
import { MASK_FRAME, type PixelBox } from "./foilMask";

/** Variation (0 à 255) d'une carte à l'autre en dessous de laquelle un point est imprimé. */
const STILL = 22;
/** Écart toléré entre la carte et sa série au même point : bords et encrage. */
const SAME = 60;
/** Part des cartes qui doivent porter la même impression. */
const AGREED = 0.75;
/** Une tache plus petite est du hasard, en points. */
const MIN_SHAPE = 120;
/** Un trou plus petit est le symbole d'une pastille, en points. */
const MAX_HOLE = 400;

/** Écart entre `colour` et la carte au point le plus proche : un scan bouge d'un point. */
function nearest(
  card: Uint8Array,
  colour: Uint8Array,
  x: number,
  y: number,
): number {
  let best = 255;
  for (let ny = Math.max(0, y - 1); ny <= y + 1; ny += 1) {
    if (ny === MASK_FRAME.height) break;
    for (let nx = Math.max(0, x - 1); nx <= x + 1; nx += 1) {
      if (nx === MASK_FRAME.width) break;
      const i = 3 * (ny * MASK_FRAME.width + nx);
      best = Math.min(
        best,
        Math.max(
          Math.abs(card[i]! - colour[0]!),
          Math.abs(card[i + 1]! - colour[1]!),
          Math.abs(card[i + 2]! - colour[2]!),
        ),
      );
    }
  }
  return best;
}

/** Bouche les fentes d'un point, sans élargir la forme. */
function closeGaps(mask: Uint8Array, width: number): Uint8Array {
  return mask.map((value, i) => {
    if (value) return value;
    const x = i % width;
    const row = x > 0 && x < width - 1 && mask[i - 1] && mask[i + 1];
    return row || (mask[i - width] && mask[i + width]) ? 1 : 0;
  });
}

/** Renverse les taches de `value` qui ont moins de `min` points. */
function dropSmall(
  mask: Uint8Array,
  width: number,
  value: 0 | 1,
  min: number,
): void {
  const seen = new Uint8Array(mask.length);
  for (let start = 0; start < mask.length; start += 1) {
    if (mask[start] !== value || seen[start]) continue;
    seen[start] = 1;
    const shape = [start];
    for (let at = 0; at < shape.length; at += 1) {
      const i = shape[at]!;
      const x = i % width;
      for (const next of [
        x > 0 ? i - 1 : -1,
        x < width - 1 ? i + 1 : -1,
        i - width,
        i + width,
      ]) {
        if (next < 0 || next >= mask.length) continue;
        if (mask[next] !== value || seen[next]) continue;
        seen[next] = 1;
        shape.push(next);
      }
    }
    if (shape.length < min) for (const i of shape) mask[i] = 1 - value;
  }
}

/** 255 sur ce qui est imprimé dans `window`, 0 ailleurs, au format `MASK_FRAME`. */
export function printedShape(
  face: Uint8Array,
  sisters: readonly Uint8Array[],
  [left, top, right, bottom]: PixelBox,
): Uint8Array {
  const width = right - left;
  const middle = sisters.length >> 1;
  const agreed = Math.ceil(AGREED * sisters.length) - 1;
  const values = new Uint8Array(sisters.length);
  const usual = new Uint8Array(3);
  const mask = Uint8Array.from({ length: width * (bottom - top) }, (_, at) => {
    const x = left + (at % width);
    const y = top + Math.floor(at / width);
    for (let c = 0; c < 3; c += 1) {
      const i = 3 * (y * MASK_FRAME.width + x) + c;
      for (let s = 0; s < sisters.length; s += 1) values[s] = sisters[s]![i]!;
      usual[c] = values.sort()[middle]!;
    }
    if (nearest(face, usual, x, y) > SAME) return 0;
    for (let s = 0; s < sisters.length; s += 1) {
      values[s] = nearest(sisters[s]!, usual, x, y);
    }
    return values.sort()[agreed]! <= STILL ? 1 : 0;
  });

  const shape = closeGaps(mask, width);
  dropSmall(shape, width, 1, MIN_SHAPE);
  dropSmall(shape, width, 0, MAX_HOLE);

  const printed = new Uint8Array(MASK_FRAME.width * MASK_FRAME.height);
  shape.forEach((value, at) => {
    const y = top + Math.floor(at / width);
    if (value) printed[y * MASK_FRAME.width + left + (at % width)] = 255;
  });
  return printed;
}
