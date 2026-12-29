/**
 * Mise en page d'une carte, lue sur les cartes qui ont le même cadre : ce qui
 * change de l'une à l'autre est le dessin. Ce qui est imprimé dessus a sa forme
 * exacte dans `printedShape`. Calcul pur, pour les jeux sans mise en page déclarée.
 */
import { MASK_FRAME, type MaskLayout, type PixelBox } from "./foilMask";

/** Taille des vignettes comparées, au format de `MASK_FRAME`. */
export const THUMB = { width: 120, height: 165 } as const;
const SCALE = MASK_FRAME.width / THUMB.width;
const AREA = THUMB.width * THUMB.height;

/** Bord de carte comparé pour reconnaître un même cadre, en points de vignette. */
const RING = 9;
/** Écart de couleur (0 à 255) à partir duquel deux points diffèrent. */
const OTHER_COLOUR = 34;
/** Variation d'une carte à l'autre en dessous de laquelle un point est fixe. */
const STILL = OTHER_COLOUR * 0.75;
/** Part du bord qui peut différer sur deux cartes au même cadre. */
const RING_DOUBT = 0.22;
/** Part de la variation du dessin qu'un point doit atteindre pour en être. */
const DRAWING_SHARE = 0.4;
/** Une ligne du bord qui varie moins que cette part du dessin est un bandeau. */
const BAND_SHARE = 0.8;
const MIN_SISTERS = 6;
const MAX_SISTERS = 40;
/** Un dessin occupe au moins cette part de la carte. */
const MIN_WINDOW = 0.12;

/** Une mise en page et le nombre de cartes sur lesquelles elle est lue. */
export type MeasuredLayout = { layout: MaskLayout; cards: number };

/** Plus grand écart des trois couleurs, au point `i`. */
function gap(a: ArrayLike<number>, b: ArrayLike<number>, i: number): number {
  return Math.max(
    Math.abs(a[3 * i]! - b[3 * i]!),
    Math.abs(a[3 * i + 1]! - b[3 * i + 1]!),
    Math.abs(a[3 * i + 2]! - b[3 * i + 2]!),
  );
}

const median = (values: number[]): number =>
  values.sort((a, b) => a - b)[values.length >> 1]!;

function ringDoubt(a: Uint8Array, b: Uint8Array): number {
  let seen = 0;
  let other = 0;
  for (let i = 0; i < AREA; i += 1) {
    const x = i % THUMB.width;
    const y = Math.floor(i / THUMB.width);
    const inside =
      x >= RING &&
      x < THUMB.width - RING &&
      y >= RING &&
      y < THUMB.height - RING;
    if (inside) continue;
    seen += 1;
    if (gap(a, b, i) > OTHER_COLOUR) other += 1;
  }
  return other / seen;
}

/** Rectangle qui contient le plus de points changeants et le moins de fixes. */
function densestBox(changes: Uint8Array): PixelBox {
  const { width, height } = THUMB;
  let best = { sum: 0, box: [0, 0, 0, 0] as PixelBox };
  for (let top = 0; top < height; top += 1) {
    const columns = new Int32Array(width);
    for (let bottom = top; bottom < height; bottom += 1) {
      let sum = 0;
      let left = 0;
      for (let x = 0; x < width; x += 1) {
        columns[x]! += changes[bottom * width + x] ? 1 : -1;
        if (sum <= 0) {
          sum = 0;
          left = x;
        }
        sum += columns[x]!;
        if (sum > best.sum) {
          best = { sum, box: [left, top, x + 1, bottom + 1] };
        }
      }
    }
  }
  return best.box;
}

/** `box` sans les bandeaux du haut et du bas : un nom posé en transparence sur le dessin. */
function withoutBands(spread: Uint8Array, box: PixelBox): PixelBox {
  const [left, top, right, bottom] = box;
  const rows = Array.from({ length: bottom - top }, (_, y) => {
    const start = (top + y) * THUMB.width;
    const row = spread.subarray(start + left, start + right);
    // Une étiquette posée sur le dessin ne varie pas : elle ne compte pas.
    const alive = row.filter((value) => value > STILL);
    return alive.reduce((sum, value) => sum + value, 0) / (alive.length || 1);
  });
  const enough = BAND_SHARE * median([...rows]);
  const first = rows.findIndex((row) => row >= enough);
  const last = rows.findLastIndex((row) => row >= enough);
  // Un bandeau commence d'un coup ; un dessin sombre s'éteint peu à peu.
  const mean = (from: number, to: number) => {
    const part = rows.slice(Math.max(0, from), to);
    return part.reduce((sum, value) => sum + value, 0) / (part.length || 1);
  };
  const sharpTop =
    mean(first - 4, first) < BAND_SHARE * mean(first + 1, first + 5);
  const sharpBottom =
    mean(last + 1, last + 5) < BAND_SHARE * mean(last - 4, last);
  return [
    left,
    sharpTop ? top + first : top,
    right,
    sharpBottom ? top + last + 1 : bottom,
  ];
}

const toFrame = (box: PixelBox) =>
  box.map((value) => Math.round(value * SCALE)) as unknown as PixelBox;

/** Rangs, dans `others`, des cartes au même cadre que `face`, les plus proches d'abord. */
export function sameFrame(
  face: Uint8Array,
  others: readonly Uint8Array[],
): number[] {
  const found = others
    .map((other, at) => ({ at, doubt: ringDoubt(face, other) }))
    .filter(({ doubt }) => doubt < RING_DOUBT)
    .sort((a, b) => a.doubt - b.doubt)
    .slice(0, MAX_SISTERS)
    .map(({ at }) => at);
  return found.length < MIN_SISTERS ? [] : found;
}

/**
 * Fenêtre du dessin de `face`. Images RVB brutes de taille `THUMB`. `null` :
 * trop peu de cartes ont ce cadre pour en juger.
 */
export function measuredLayout(
  face: Uint8Array,
  others: readonly Uint8Array[],
): MeasuredLayout | null {
  const sisters = sameFrame(face, others).map((at) => others[at]!);
  if (sisters.length === 0) return null;

  const usual = new Uint8Array(3 * AREA);
  for (let i = 0; i < 3 * AREA; i += 1) {
    usual[i] = median(sisters.map((sister) => sister[i]!));
  }
  const spread = Uint8Array.from({ length: AREA }, (_, i) =>
    median(sisters.map((sister) => gap(sister, usual, i))),
  );
  // Un texte ou un personnage en transparence change aussi, mais moins que le dessin.
  const drawing = spread.toSorted()[Math.floor(0.9 * AREA)]!;
  const enough = Math.max(STILL, DRAWING_SHARE * drawing);
  const changes = spread.map((value) => (value > enough ? 1 : 0));

  const window = withoutBands(spread, densestBox(changes));
  const [left, top, right, bottom] = window;
  if ((right - left) * (bottom - top) < MIN_WINDOW * AREA) return null;
  return { layout: { window: toFrame(window) }, cards: sisters.length };
}
