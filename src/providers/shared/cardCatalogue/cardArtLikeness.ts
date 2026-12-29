/**
 * Deux images montrent-elles la même illustration ?
 *
 * Les listes de cartes donnent un numéro, et un numéro porte plusieurs tirages
 * (base, promo, parallèle) aux illustrations différentes. L'image tranche : la
 * fenêtre d'illustration est réduite à quelques pixels, puis corrélée. La
 * langue du texte, la taille et la compression changent peu le résultat.
 *
 * Mesuré le 2026-12-27 sur 22 000 faces Dragon Ball Masters comparées à celle
 * de l'éditeur : 96 % au-dessus de 0,8 ou sous 0,5, presque rien entre les deux.
 */
import sharp from "sharp";

import { cardArtBandRect } from "@/core/identify/embedMath";

/** Sous ce score, c'est l'illustration d'un autre tirage. */
export const OTHER_PRINT_BELOW = 0.6;
/** À partir de ce score, c'est la même. Entre les deux : non prouvé. */
export const SAME_PRINT_FROM = 0.8;
/** Même illustration et rien d'ajouté. */
export const SURELY_SAME_PRINT = 0.97;

const GRID = { width: 24, height: 20 } as const;

/**
 * Un tampon (« Judge », « Collector ») est souvent posé sous l'illustration :
 * la corrélation ne le voit pas. L'écart moyen de la zone la plus différente
 * de la carte entière, lui, le montre. Mesuré le 2026-12-27 sur 480 faces :
 * 32 à 86 avec un tampon, 13 en médiane et 29 au plus sans.
 */
const STAMP_GAP = 30;
const STAMPED = 0.9;
const CARD_GRID = { width: 24, height: 34 } as const;
const STAMP_ZONE = { width: 4, height: 3 } as const;

type ArtSignature = { landscape: boolean; values: Float64Array };

/** Retire la marge transparente d'une image détourée ; sinon la rend telle quelle. */
export async function trimTransparentMargin(image: Buffer): Promise<Buffer> {
  const { hasAlpha } = await sharp(image).metadata();
  if (!hasAlpha) return image;
  try {
    return await sharp(image)
      .trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 10 })
      .png()
      .toBuffer();
  } catch {
    return image;
  }
}

async function artSignature(
  image: Buffer,
  turn: 0 | 90 | 270 = 0,
): Promise<ArtSignature | null> {
  const upright = await sharp(image)
    .flatten({ background: "#ffffff" })
    .rotate(turn)
    .toColourspace("srgb")
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height, channels } = upright.info;
  const band = cardArtBandRect(width, height);
  if (!band) return null;
  const pixels = await sharp(upright.data, { raw: { width, height, channels } })
    .extract(band)
    .resize(GRID.width, GRID.height, { fit: "fill" })
    .toColourspace("srgb")
    .raw()
    .toBuffer();
  const values = Float64Array.from(pixels);
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  let norm = 0;
  for (let i = 0; i < values.length; i += 1) {
    values[i]! -= mean;
    norm += values[i]! ** 2;
  }
  // Image unie : rien à comparer.
  if (norm < 1) return null;
  norm = Math.sqrt(norm);
  for (let i = 0; i < values.length; i += 1) values[i]! /= norm;
  return { landscape: width > height, values };
}

function cardPixels(image: Buffer): Promise<Buffer> {
  return sharp(image)
    .flatten({ background: "#ffffff" })
    .toColourspace("srgb")
    .removeAlpha()
    .resize(CARD_GRID.width, CARD_GRID.height, { fit: "fill" })
    .raw()
    .toBuffer();
}

/**
 * Écart moyen (0 à 255) de la zone où les deux cartes diffèrent le plus, sur la
 * carte entière : un tampon, un cadre ou une dorure absents le font monter.
 */
export async function widestLocalGap(a: Buffer, b: Buffer): Promise<number> {
  const [left, right] = await Promise.all([cardPixels(a), cardPixels(b)]);
  const channels = left.length / (CARD_GRID.width * CARD_GRID.height);
  let widest = 0;
  for (let top = 0; top + STAMP_ZONE.height <= CARD_GRID.height; top += 1) {
    for (let from = 0; from + STAMP_ZONE.width <= CARD_GRID.width; from += 1) {
      let sum = 0;
      for (let y = top; y < top + STAMP_ZONE.height; y += 1) {
        const start = (y * CARD_GRID.width + from) * channels;
        const end = start + STAMP_ZONE.width * channels;
        for (let i = start; i < end; i += 1) {
          sum += Math.abs(left[i]! - right[i]!);
        }
      }
      widest = Math.max(widest, sum);
    }
  }
  return widest / (STAMP_ZONE.width * STAMP_ZONE.height * channels);
}

function correlation(a: ArtSignature, b: ArtSignature): number {
  let sum = 0;
  for (let i = 0; i < a.values.length; i += 1) {
    sum += a.values[i]! * b.values[i]!;
  }
  return sum;
}

/**
 * Ressemblance de deux illustrations, de -1 à 1 ; `null` si l'une est
 * illisible. Une carte couchée est servie debout par certains sites : quand
 * les orientations diffèrent, les deux quarts de tour sont essayés. Une carte
 * tamponnée d'un seul côté reste la même illustration, sans être sûre.
 */
export async function cardArtLikeness(
  reference: Buffer,
  candidate: Buffer,
): Promise<number | null> {
  try {
    const [refImage, image] = await Promise.all([
      trimTransparentMargin(reference),
      trimTransparentMargin(candidate),
    ]);
    const ref = await artSignature(refImage);
    const straight = await artSignature(image);
    if (!ref || !straight) return null;
    if (ref.landscape === straight.landscape) {
      const score = correlation(ref, straight);
      if (score < SURELY_SAME_PRINT) return score;
      const stamped = (await widestLocalGap(refImage, image)) >= STAMP_GAP;
      return stamped ? STAMPED : score;
    }
    const turned = await Promise.all([
      artSignature(image, 90),
      artSignature(image, 270),
    ]);
    const scores = turned.flatMap((side) =>
      side ? [correlation(ref, side)] : [],
    );
    return scores.length ? Math.max(...scores) : null;
  } catch {
    return null;
  }
}
