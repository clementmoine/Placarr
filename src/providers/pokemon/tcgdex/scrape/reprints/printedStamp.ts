/**
 * Logo imprimé en plus sur toutes les cartes d'une série (M doré, anniversaire).
 * C'est la seule chose qui ne change pas d'une carte à l'autre : on le trouve en
 * comparant les scans redressés, sans le dessiner.
 */
import type { RawImage } from "./faceAlign";
import { boxPixels } from "./foilWindow";
import type { FaceBox } from "./reprintFace";

export type PrintedStamp = {
  width: number;
  height: number;
  /** Pixels du logo, leur couleur et leur opacité de 0 à 1. */
  pixels: { i: number; color: [number, number, number]; alpha: number }[];
};

/** Il faut assez d'illustrations différentes pour isoler le logo. */
const MIN_CARDS = 5;
/** Écart entre cartes : sous le premier, logo ; au-delà du second, dessin. */
const SAME = 60;
const DIFFERENT = 105;
/** Écart à l'image nette, qui n'a pas le logo : écarte le cadre commun. */
const ADDED = 45;

const at = (values: number[], share: number) => {
  values.sort((a, b) => a - b);
  return values[
    Math.min(values.length - 1, Math.floor(values.length * share))
  ]!;
};

export function findStamp(
  cards: readonly { clean: RawImage; scan: RawImage }[],
  box: FaceBox,
): PrintedStamp | null {
  if (cards.length < MIN_CARDS) return null;
  const { width, height } = cards[0]!.clean;
  const pixels: PrintedStamp["pixels"] = [];
  for (const i of boxPixels(box, width, height)) {
    const color: [number, number, number] = [0, 0, 0];
    let spread = 0;
    for (let c = 0; c < 3; c += 1) {
      const seen = cards.map(({ scan }) => scan.data[3 * i + c]!);
      color[c] = at([...seen], 0.5);
      spread += at(
        seen.map((value) => Math.abs(value - color[c]!)),
        0.7,
      );
    }
    if (spread >= DIFFERENT) continue;
    const added = at(
      cards.map(({ clean }) =>
        [0, 1, 2].reduce(
          (sum, c) => sum + Math.abs(clean.data[3 * i + c]! - color[c]!),
          0,
        ),
      ),
      0.5,
    );
    if (added < ADDED) continue;
    const alpha = Math.min(1, (DIFFERENT - spread) / (DIFFERENT - SAME));
    pixels.push({ i, color, alpha });
  }
  return pixels.length > 0 ? { width, height, pixels } : null;
}

/** Pose le logo sur l'image nette ; il est opaque, donc sans foil dessous. */
export function pasteStamp(
  face: Uint8Array,
  mask: Uint8Array,
  stamp: PrintedStamp,
): void {
  for (const { i, color, alpha } of stamp.pixels) {
    for (let c = 0; c < 3; c += 1) {
      const k = 3 * i + c;
      face[k] = Math.round(face[k]! * (1 - alpha) + color[c]! * alpha);
    }
    mask[i] = Math.round(mask[i]! * (1 - alpha));
  }
}
