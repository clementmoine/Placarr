/**
 * Deux scans d'une même carte portent-ils le même texte imprimé ?
 *
 * L'illustration ne dit rien de la langue : seuls l'en-tête (« 80 HP » /
 * « 80 PV ») et le pavé de texte sont comparés, bloc par bloc, chacun recherché
 * autour de sa place parce que deux scans ne sont pas cadrés pareil. Mesuré le
 * 2026-12-26 sur 34 000 paires FR / EN, contre une lecture OCR : voir
 * `docs/backlog/2026-12-26-faces-fr-anglaises.md`.
 */
import sharp from "sharp";

const WIDTH = 400;
const HEIGHT = 558;
/** Décalage toléré entre deux scans, en pixels de l'image réduite. */
const REACH = 10;
const BLOCK_WIDTH = 48;
const BLOCK_HEIGHT = 20;
const BLUR = 4;
/** Relief sous lequel un bloc est un fond uni, sans texte. */
const MIN_RELIEF = 14;

/** Zones de texte, en fractions de la face, et nombre de blocs gardés. */
const HEADER = { x0: 0.04, x1: 0.88, y0: 0.02, y1: 0.1, keep: 14 };
const BODY = { x0: 0.1, x1: 0.92, y0: 0.54, y1: 0.86, keep: 40 };
type Zone = typeof HEADER;

/** Relief du texte : image grise moins sa moyenne locale. */
export type PrintedText = Float32Array;

export type ZoneMatch = {
  blocks: number;
  min: number;
  /** Premier quart et médiane des ressemblances, de -1 à 1. */
  low: number;
  mid: number;
};
export type TextMatch = { header: ZoneMatch; body: ZoneMatch };

export async function readPrintedText(file: string): Promise<PrintedText> {
  const gray = await sharp(file)
    .greyscale()
    .resize(WIDTH, HEIGHT, { fit: "fill" })
    .raw()
    .toBuffer();
  const stride = WIDTH + 1;
  const sums = new Float64Array(stride * (HEIGHT + 1));
  for (let y = 0; y < HEIGHT; y += 1) {
    let row = 0;
    for (let x = 0; x < WIDTH; x += 1) {
      row += gray[y * WIDTH + x]!;
      sums[(y + 1) * stride + x + 1] = sums[y * stride + x + 1]! + row;
    }
  }
  const relief = new Float32Array(WIDTH * HEIGHT);
  for (let y = 0; y < HEIGHT; y += 1) {
    const top = Math.max(0, y - BLUR);
    const bottom = Math.min(HEIGHT, y + BLUR + 1);
    for (let x = 0; x < WIDTH; x += 1) {
      const left = Math.max(0, x - BLUR);
      const right = Math.min(WIDTH, x + BLUR + 1);
      const sum =
        sums[bottom * stride + right]! -
        sums[top * stride + right]! -
        sums[bottom * stride + left]! +
        sums[top * stride + left]!;
      relief[y * WIDTH + x] =
        gray[y * WIDTH + x]! - sum / ((right - left) * (bottom - top));
    }
  }
  return relief;
}

/** Corrélation d'un bloc et de son vis-à-vis décalé ; `step` 2 = un point sur quatre. */
function blockMatch(
  a: PrintedText,
  b: PrintedText,
  left: number,
  top: number,
  dx: number,
  dy: number,
  step: 1 | 2,
): number {
  let ab = 0;
  let aa = 0;
  let bb = 0;
  for (let y = top; y < top + BLOCK_HEIGHT; y += step) {
    const shift = step === 2 ? (y >> 1) & 1 : 0;
    for (let x = left + shift; x < left + BLOCK_WIDTH; x += step) {
      const u = a[y * WIDTH + x]!;
      const v = b[(y + dy) * WIDTH + x + dx]!;
      ab += u * v;
      aa += u * u;
      bb += v * v;
    }
  }
  return ab / Math.sqrt(aa * bb + 1e-6);
}

function bestBlockMatch(
  a: PrintedText,
  b: PrintedText,
  left: number,
  top: number,
): number {
  let best = -1;
  let at: [number, number] = [0, 0];
  for (let dy = Math.max(-REACH, -top); dy <= REACH; dy += 1) {
    for (let dx = -REACH; dx <= REACH; dx += 1) {
      const score = blockMatch(a, b, left, top, dx, dy, 2);
      if (score <= best) continue;
      best = score;
      at = [dx, dy];
    }
  }
  return blockMatch(a, b, left, top, at[0], at[1], 1);
}

function zoneMatch(a: PrintedText, b: PrintedText, zone: Zone): ZoneMatch {
  const blocks: { relief: number; left: number; top: number }[] = [];
  const bottom = HEIGHT * zone.y1;
  const right = WIDTH * zone.x1;
  for (
    let top = Math.round(HEIGHT * zone.y0);
    top + BLOCK_HEIGHT <= bottom;
    top += BLOCK_HEIGHT
  ) {
    for (
      let left = Math.round(WIDTH * zone.x0);
      left + BLOCK_WIDTH <= right;
      left += BLOCK_WIDTH
    ) {
      let energy = 0;
      for (let y = top; y < top + BLOCK_HEIGHT; y += 1) {
        for (let x = left; x < left + BLOCK_WIDTH; x += 1) {
          energy += a[y * WIDTH + x]! ** 2;
        }
      }
      const relief = Math.sqrt(energy / (BLOCK_WIDTH * BLOCK_HEIGHT));
      if (relief >= MIN_RELIEF) blocks.push({ relief, left, top });
    }
  }
  const scores = blocks
    .sort((x, y) => y.relief - x.relief)
    .slice(0, zone.keep)
    .map(({ left, top }) => bestBlockMatch(a, b, left, top))
    .sort((x, y) => x - y);
  const at = (part: number) =>
    scores[Math.floor((scores.length - 1) * part)] ?? 0;
  return { blocks: scores.length, min: at(0), low: at(0.25), mid: at(0.5) };
}

export function comparePrintedText(a: PrintedText, b: PrintedText): TextMatch {
  return { header: zoneMatch(a, b, HEADER), body: zoneMatch(a, b, BODY) };
}

/**
 * `same` : même langue, sûr. `different` : langues différentes, sûr.
 * `unclear` : trop peu de texte, ou deux scans trop inégaux.
 */
export function textVerdict({
  header,
  body,
}: TextMatch): "same" | "different" | "unclear" {
  if (header.blocks >= 3) {
    // La même image, au bloc près.
    if (
      header.blocks + body.blocks >= 15 &&
      header.min >= 0.9 &&
      body.min >= 0.9
    ) {
      return "same";
    }
    // Deux scans du même texte : il en faut assez pour que l'art n'y pèse rien.
    if (
      body.blocks >= 22 &&
      header.min >= 0.55 &&
      header.low >= 0.68 &&
      body.min >= 0.5 &&
      body.low >= 0.65
    ) {
      return "same";
    }
  }
  return body.blocks >= 10 && body.mid < 0.5 ? "different" : "unclear";
}
