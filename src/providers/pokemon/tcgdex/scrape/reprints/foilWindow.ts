/**
 * Zones brillantes de la fenêtre d'illustration, mesurées sur les scans d'une
 * carte. Une encre translucide laisse voir le grain du foil et s'assombrit ;
 * l'encre opaque (le Pokémon) garde son dessin. Les deux indices échouent
 * chacun sur des cartes différentes : on les pèse ensemble, puis on fait
 * suivre au résultat les contours et les couleurs de l'image nette.
 */
import type { RawImage } from "./faceAlign";
import type { FaceBox } from "./reprintFace";

/** Taille de travail : celle des masques de l'éditeur. */
export const WINDOW_SIZE = { width: 366, height: 512 } as const;

/**
 * Poids des indices, réglés le 2026-12-26 par régression logistique sur les
 * cartes de 2014 à 2024 dont l'éditeur a dessiné le masque (scans où le foil se
 * voit). Bonne part de fenêtre bien classée sur des cartes non apprises : 85 %
 * en moyenne, contre 70 % pour l'écart d'encre seul et 77 % pour le grain seul.
 */
const WEIGHTS = {
  bias: 2.123,
  grain: 1.662,
  wideGrain: 0.521,
  inkGap: 0.511,
  detail: -1.359,
  ink: -0.138,
  fidelity: -1.024,
  grainInDetail: -0.665,
  gapInInk: 0.107,
  inset: -0.86,
} as const;

/** Bas de carte, encre opaque : exposition du scan et bruit de fond. */
const EXPOSURE_BOX: FaceBox = [0.12, 0.62, 0.88, 0.88];
const NOISE_BOX: FaceBox = [0.1, 0.58, 0.9, 0.9];
/** Marge laissée au liseré de la fenêtre. */
const INSET = 0.008;
const COLOR_PULL = 0.35;
const COLOR_PASSES = 3;
/** Plus petites zones gardées, en pixels de travail. */
const MIN_OPAQUE_PATCH = 420;
const MIN_FOIL_PATCH = 320;

export type FoilReading = {
  /** Indice par pixel, positif sur le foil, ramené autour de ±1. */
  score: Float32Array;
  /** Part de l'écart expliquée par deux groupes, de 0 à 1. */
  separation: number;
  /** Distance entre les deux groupes. */
  spread: number;
  /** Grain médian du groupe brillant, en logarithme au-dessus du bruit. */
  grain: number;
};

type Pixels = Uint8Array | Float32Array;

function boxMean(
  source: ArrayLike<number>,
  width: number,
  height: number,
  radius: number,
): Float32Array {
  const stride = width + 1;
  const sums = new Float64Array(stride * (height + 1));
  for (let y = 0; y < height; y += 1) {
    let row = 0;
    for (let x = 0; x < width; x += 1) {
      row += source[y * width + x]!;
      sums[(y + 1) * stride + x + 1] = sums[y * stride + x + 1]! + row;
    }
  }
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(height, y + radius + 1);
    for (let x = 0; x < width; x += 1) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(width, x + radius + 1);
      out[y * width + x] =
        (sums[y1 * stride + x1]! -
          sums[y0 * stride + x1]! -
          sums[y1 * stride + x0]! +
          sums[y0 * stride + x0]!) /
        ((x1 - x0) * (y1 - y0));
    }
  }
  return out;
}

const times = (a: Float32Array, b: Float32Array) =>
  a.map((value, i) => value * b[i]!);

function channel(data: Pixels, c: number): Float32Array {
  return Float32Array.from(
    { length: data.length / 3 },
    (_, i) => data[3 * i + c]!,
  );
}

function middle(values: number[]): number {
  values.sort((a, b) => a - b);
  return values[values.length >> 1] ?? 0;
}

/** Pixels d'une zone, retirée de `inset` sur ses quatre côtés. */
export function boxPixels(
  box: FaceBox,
  width: number,
  height: number,
  inset = 0,
): number[] {
  const out: number[] = [];
  for (
    let y = Math.ceil((box[1] + inset) * height);
    y < (box[3] - inset) * height;
    y += 1
  ) {
    for (
      let x = Math.ceil((box[0] + inset) * width);
      x < (box[2] - inset) * width;
      x += 1
    ) {
      out.push(y * width + x);
    }
  }
  return out;
}

/** Coupe une série en deux groupes au mieux (Otsu), aucun sous 10 %. */
export function splitInTwo(values: readonly number[]): {
  threshold: number;
  separation: number;
  spread: number;
} {
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  const total = sorted.reduce((sum, value) => sum + value, 0);
  const mean = total / n;
  const variance = sorted.reduce((sum, value) => sum + (value - mean) ** 2, 0);
  let low = 0;
  let best = { threshold: mean, separation: 0, spread: 0 };
  for (let i = 0; i < n - 1; i += 1) {
    low += sorted[i]!;
    if (i < n * 0.1 || i > n * 0.9) continue;
    const spread = (total - low) / (n - i - 1) - low / (i + 1);
    const between = ((i + 1) * (n - i - 1) * spread ** 2) / n;
    if (variance > 0 && between / variance > best.separation) {
      best = {
        threshold: (sorted[i]! + sorted[i + 1]!) / 2,
        separation: between / variance,
        spread,
      };
    }
  }
  return best;
}

const RADIUS = 14;
const NEAR = Float64Array.from({ length: 2 * RADIUS * RADIUS + 1 }, (_, d) =>
  Math.exp(-d / 160),
);
const ALIKE = Float64Array.from({ length: 3 * 255 + 1 }, (_, d) =>
  Math.exp(-(d * d) / 1800),
);

/** Moyenne entre voisins de même couleur sur l'image nette. */
function followDrawing(
  clean: Pixels,
  values: Float32Array,
  pixels: readonly number[],
  width: number,
): Float32Array {
  const inside = new Uint8Array(values.length);
  for (const i of pixels) inside[i] = 1;
  const out = new Float32Array(values.length);
  for (const i of pixels) {
    const x = i % width;
    let sum = 0;
    let weight = 0;
    for (let dy = -RADIUS; dy <= RADIUS; dy += 2) {
      for (let dx = -RADIUS; dx <= RADIUS; dx += 2) {
        const j = i + dy * width + dx;
        if (x + dx < 0 || x + dx >= width || !inside[j]) continue;
        const color =
          Math.abs(clean[3 * i]! - clean[3 * j]!) +
          Math.abs(clean[3 * i + 1]! - clean[3 * j + 1]!) +
          Math.abs(clean[3 * i + 2]! - clean[3 * j + 2]!);
        const w = ALIKE[Math.round(color)]! * NEAR[dx * dx + dy * dy]!;
        sum += w * values[j]!;
        weight += w;
      }
    }
    out[i] = sum / weight;
  }
  return out;
}

/** Lit un scan redressé. Les deux images sont à la même taille. */
export function readFoil(
  clean: RawImage,
  scan: RawImage,
  window: FaceBox,
): FoilReading {
  const { width, height } = clean;
  const size = width * height;
  const grain = new Float32Array(size);
  const wideGrain = new Float32Array(size);
  const detail = new Float32Array(size);
  const shared = new Float32Array(size);
  const ink = new Float32Array(size);
  const seen = new Float32Array(size);
  const exposure = boxPixels(EXPOSURE_BOX, width, height);

  for (let c = 0; c < 3; c += 1) {
    const drawn = channel(clean.data, c);
    const scanned = channel(scan.data, c);
    let wanted = 0;
    let measured = 0;
    for (const i of exposure) {
      wanted += drawn[i]!;
      measured += scanned[i]!;
    }
    const gain = measured > 0 ? wanted / measured : 1;
    const a = boxMean(drawn, width, height, 1);
    const b = boxMean(scanned, width, height, 1);
    // Ce que le dessin net n'explique pas dans le scan : le grain du foil.
    for (const [radius, residue] of [
      [5, grain],
      [12, wideGrain],
    ] as const) {
      const meanA = boxMean(a, width, height, radius);
      const meanB = boxMean(b, width, height, radius);
      const aa = boxMean(times(a, a), width, height, radius);
      const bb = boxMean(times(b, b), width, height, radius);
      const ab = boxMean(times(a, b), width, height, radius);
      for (let i = 0; i < size; i += 1) {
        const varA = Math.max(0, aa[i]! - meanA[i]! ** 2);
        const varB = Math.max(0, bb[i]! - meanB[i]! ** 2);
        const cov = ab[i]! - meanA[i]! * meanB[i]!;
        residue[i] = residue[i]! + Math.max(0, varB - cov ** 2 / (varA + 20));
        if (residue === grain) {
          detail[i] = detail[i]! + varA;
          shared[i] = shared[i]! + cov;
        }
      }
    }
    for (let i = 0; i < size; i += 1) {
      ink[i] = ink[i]! + drawn[i]!;
      seen[i] = seen[i]! + Math.min(255, scanned[i]! * gain);
    }
  }

  // Bruit propre au scan : le tiers le moins dessiné du bas de carte.
  const quiet = boxPixels(NOISE_BOX, width, height)
    .filter((i) => i % 2 === 0 && Math.floor(i / width) % 2 === 0)
    .sort((a, b) => detail[a]! - detail[b]!);
  quiet.length = Math.max(1, Math.floor(quiet.length / 3));
  const noise = Math.log(middle(quiet.map((i) => grain[i]!)) + 4);
  const wideNoise = Math.log(middle(quiet.map((i) => wideGrain[i]!)) + 4);
  const gap = boxMean(
    ink.map((value, i) => (value - seen[i]!) / (value + 40)),
    width,
    height,
    3,
  );

  const pixels = boxPixels(window, width, height, INSET);
  const features = [
    (i: number) => Math.log(grain[i]! + 4) - noise,
    (i: number) => Math.log(wideGrain[i]! + 4) - wideNoise,
    (i: number) => gap[i]!,
    (i: number) => Math.log(detail[i]! + 4),
    (i: number) => ink[i]!,
    (i: number) => shared[i]! / (detail[i]! + 20),
  ].map((feature) => {
    // Chaque indice est rapporté à la fenêtre : un scan pâle vaut un scan vif.
    const values = new Float32Array(size);
    let mean = 0;
    for (const i of pixels) mean += (values[i] = feature(i)) / pixels.length;
    let variance = 0;
    for (const i of pixels) variance += (values[i]! - mean) ** 2;
    const deviation = Math.sqrt(variance / pixels.length) + 1e-6;
    for (const i of pixels) values[i] = (values[i]! - mean) / deviation;
    return values;
  });
  const [g, wide, gaps, drawing, tint, fidelity] = features as [
    Float32Array,
    Float32Array,
    Float32Array,
    Float32Array,
    Float32Array,
    Float32Array,
  ];
  const score = new Float32Array(size);
  for (const i of pixels) {
    const u = ((i % width) / width - window[0]) / (window[2] - window[0]);
    const v =
      (Math.floor(i / width) / height - window[1]) / (window[3] - window[1]);
    const inset = Math.min(0.3, Math.max(0, Math.min(u, 1 - u, v)));
    score[i] =
      WEIGHTS.bias +
      WEIGHTS.grain * g[i]! +
      WEIGHTS.wideGrain * wide[i]! +
      WEIGHTS.inkGap * gaps[i]! +
      WEIGHTS.detail * drawing[i]! +
      WEIGHTS.ink * tint[i]! +
      WEIGHTS.fidelity * fidelity[i]! +
      WEIGHTS.grainInDetail * g[i]! * drawing[i]! +
      WEIGHTS.gapInInk * gaps[i]! * tint[i]! +
      WEIGHTS.inset * (inset * 10 - 1.5);
  }
  const smooth = followDrawing(clean.data, score, pixels, width);
  const { threshold, separation, spread } = splitInTwo(
    pixels.filter((_, k) => k % 7 === 0).map((i) => smooth[i]!),
  );
  const half = spread / 2 || 1;
  for (const i of pixels) smooth[i] = (smooth[i]! - threshold) / half;
  const foil = pixels.filter((i) => smooth[i]! > 0);
  return {
    score: smooth,
    separation,
    spread,
    grain: middle(foil.map((i) => Math.log(grain[i]! + 4))) - noise,
  };
}

/** Penchant de chaque couleur du dessin pour le foil, d'après `score`. */
function colorLeaning(
  clean: Pixels,
  score: Float32Array,
  pixels: readonly number[],
): (i: number) => number {
  const side = 8;
  const bins = side ** 3;
  const bin = (i: number) =>
    (clean[3 * i]! >> 5) * side * side +
    (clean[3 * i + 1]! >> 5) * side +
    (clean[3 * i + 2]! >> 5);
  const counts = [
    new Float64Array(bins).fill(0.5),
    new Float64Array(bins).fill(0.5),
  ] as const;
  for (const i of pixels) counts[score[i]! > 0 ? 0 : 1][bin(i)]! += 1;
  const share = [1, 0.25, 0.06, 0.015];
  const [foil, opaque] = counts.map((count) => {
    const out = new Float64Array(bins);
    for (let k = 0; k < bins; k += 1) {
      const at = [Math.floor(k / 64), Math.floor(k / 8) % 8, k % 8];
      let sum = 0;
      let weight = 0;
      for (let d = 0; d < 27; d += 1) {
        const step = [
          Math.floor(d / 9) - 1,
          (Math.floor(d / 3) % 3) - 1,
          (d % 3) - 1,
        ];
        const near = at.map((value, c) => value + step[c]!);
        if (near.some((value) => value < 0 || value >= side)) continue;
        const w = share[step.reduce((n, value) => n + Math.abs(value), 0)]!;
        sum += w * count[near[0]! * 64 + near[1]! * 8 + near[2]!]!;
        weight += w;
      }
      out[k] = sum / weight;
    }
    return out;
  }) as [Float64Array, Float64Array];
  const total = (values: Float64Array) =>
    values.reduce((sum, value) => sum + value, 0) + 2 * bins;
  const foilTotal = total(foil);
  const opaqueTotal = total(opaque);
  const leaning = foil.map((value, k) =>
    Math.max(
      -3,
      Math.min(
        3,
        Math.log((value + 2) / foilTotal / ((opaque[k]! + 2) / opaqueTotal)),
      ),
    ),
  );
  return (i) => leaning[bin(i)]!;
}

/** Efface les taches plus petites que le minimum de leur camp. */
function dropSpecks(
  lit: Uint8Array,
  pixels: readonly number[],
  width: number,
): void {
  const inside = new Uint8Array(lit.length);
  for (const i of pixels) inside[i] = 1;
  for (const [kind, minimum] of [
    [0, MIN_OPAQUE_PATCH],
    [1, MIN_FOIL_PATCH],
  ] as const) {
    const visited = new Uint8Array(lit.length);
    for (const start of pixels) {
      if (visited[start] || lit[start] !== kind) continue;
      const patch = [start];
      visited[start] = 1;
      for (let k = 0; k < patch.length; k += 1) {
        const i = patch[k]!;
        for (const j of [i - 1, i + 1, i - width, i + width]) {
          if (!inside[j] || visited[j] || lit[j] !== kind) continue;
          visited[j] = 1;
          patch.push(j);
        }
      }
      if (patch.length < minimum) for (const i of patch) lit[i] = 1 - kind;
    }
  }
}

/**
 * Masque de la fenêtre, 0 ou 255, nul autour. Les lectures de plusieurs scans
 * se complètent : le foil n'y est jamais éclairé de la même façon.
 */
export function windowMask(
  clean: RawImage,
  readings: readonly FoilReading[],
  window: FaceBox,
): Uint8Array {
  const { width, height } = clean;
  const pixels = boxPixels(window, width, height, INSET);
  const mean = new Float32Array(width * height);
  for (const { score } of readings) {
    for (const i of pixels) mean[i]! += score[i]! / readings.length;
  }
  let score: Float32Array = mean;
  for (let pass = 0; pass < COLOR_PASSES; pass += 1) {
    const leaning = colorLeaning(clean.data, score, pixels);
    const pulled = mean.slice();
    for (const i of pixels) pulled[i]! += COLOR_PULL * leaning(i);
    score = followDrawing(clean.data, pulled, pixels, width);
  }
  const lit = new Uint8Array(width * height);
  const calm = boxMean(score, width, height, 1);
  for (const i of pixels) lit[i] = calm[i]! > 0 ? 1 : 0;
  dropSpecks(lit, pixels, width);

  // Le retrait ne servait qu'à la mesure : le foil va jusqu'au liseré.
  const last = pixels[pixels.length - 1]!;
  const x0 = pixels[0]! % width;
  const x1 = last % width;
  const y0 = Math.floor(pixels[0]! / width);
  const y1 = Math.floor(last / width);
  const out = new Uint8Array(lit.length);
  for (const i of boxPixels(window, width, height)) {
    const x = Math.max(x0, Math.min(x1, i % width));
    const y = Math.max(y0, Math.min(y1, Math.floor(i / width)));
    out[i] = lit[y * width + x]! * 255;
  }
  return out;
}

/**
 * Le scan montre-t-il le foil ? Relevé sur 2011 à 2026 : 10 × séparation +
 * grain vaut 9,0 et plus sur un foil visible, 8,9 au plus sur les images
 * numériques et les versions mates, dont l'écart reste d'ordinaire sous 3,3.
 */
const MIN_EVIDENCE = 8.95;
const MIN_SPREAD = 3.3;

export function showsFoil(reading: Omit<FoilReading, "score">): boolean {
  return (
    reading.spread >= MIN_SPREAD &&
    10 * reading.separation + reading.grain >= MIN_EVIDENCE
  );
}

/** Part éclairée d'une zone, de 0 à 1. */
export function litShare(
  mask: ArrayLike<number>,
  width: number,
  box: FaceBox,
): number {
  const pixels = boxPixels(box, width, mask.length / width);
  let lit = 0;
  for (const i of pixels) if (mask[i]! >= 90) lit += 1;
  return lit / Math.max(1, pixels.length);
}
