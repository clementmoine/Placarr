/**
 * Alignement d'un scan sur l'image nette de la même illustration, et mesure de
 * leur ressemblance. Images en niveaux de gris ou RVB brutes, sans fichier.
 */
export type RawImage = {
  data: Uint8Array | Float32Array;
  width: number;
  height: number;
  channels: 1 | 3;
};

/** Décalage x / y, échelle x / y (fractions de la face) et rotation (rad). */
export type FacePose = readonly [number, number, number, number, number];

const IDENTITY: FacePose = [0, 0, 1, 1, 0];

export function toGray(image: RawImage): RawImage {
  if (image.channels === 1) return image;
  const out = new Float32Array(image.width * image.height);
  for (let i = 0; i < out.length; i += 1) {
    out[i] =
      0.299 * image.data[3 * i]! +
      0.587 * image.data[3 * i + 1]! +
      0.114 * image.data[3 * i + 2]!;
  }
  return { ...image, data: out, channels: 1 };
}

/** Corrélation de deux séries de même longueur, de -1 à 1. */
export function correlation(
  a: ArrayLike<number>,
  b: ArrayLike<number>,
): number {
  const n = a.length;
  let sa = 0;
  let sb = 0;
  let saa = 0;
  let sbb = 0;
  let sab = 0;
  for (let i = 0; i < n; i += 1) {
    const x = a[i]!;
    const y = b[i]!;
    sa += x;
    sb += y;
    saa += x * x;
    sbb += y * y;
    sab += x * y;
  }
  const spread = Math.sqrt((saa - (sa * sa) / n) * (sbb - (sb * sb) / n));
  return spread > 0 ? (sab - (sa * sb) / n) / spread : 0;
}

function sourcePoint(
  pose: FacePose,
  x: number,
  y: number,
  aspect: number,
): [number, number] {
  const [dx, dy, sx, sy, angle] = pose;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const u = (x - 0.5) * sx;
  const v = (y - 0.5) * sy;
  return [
    0.5 + dx + u * cos - v * sin * aspect,
    0.5 + dy + (u * sin) / aspect + v * cos,
  ];
}

function sample(image: RawImage, x: number, y: number, channel: number) {
  const { width, height, channels, data } = image;
  const cx = Math.min(width - 1.001, Math.max(0, x));
  const cy = Math.min(height - 1.001, Math.max(0, y));
  const i = Math.floor(cx);
  const j = Math.floor(cy);
  const a = cx - i;
  const b = cy - j;
  const at = (px: number, py: number) =>
    data[(py * width + px) * channels + channel]!;
  return (
    (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) +
    (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b
  );
}

/** Le scan redressé, à la taille demandée. */
export function warpFace(
  scan: RawImage,
  pose: FacePose,
  width: number,
  height: number,
): RawImage {
  const { channels } = scan;
  const data = new Uint8Array(width * height * channels);
  const aspect = height / width;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [u, v] = sourcePoint(pose, x / width, y / height, aspect);
      for (let c = 0; c < channels; c += 1) {
        data[(y * width + x) * channels + c] = Math.round(
          sample(scan, u * scan.width, v * scan.height, c),
        );
      }
    }
  }
  return { data, width, height, channels };
}

/** Un point sur deux suffit aux grands paliers, quatre fois plus vite. */
const DENSE_WIDTH = 250;

/** `correlation` du scan redressé et de l'image nette, sans image intermédiaire. */
function poseScore(scan: RawImage, clean: RawImage, pose: FacePose): number {
  const { width, height } = clean;
  const stride = width > DENSE_WIDTH ? 2 : 1;
  const aspect = height / width;
  const [ox, oy] = sourcePoint(pose, 0, 0, aspect);
  const [ax, ay] = sourcePoint(pose, 1, 0, aspect);
  const [bx, by] = sourcePoint(pose, 0, 1, aspect);
  const size = scan.width;
  const maxX = size - 1.001;
  const maxY = scan.height - 1.001;
  const data = scan.data;
  let n = 0;
  let sa = 0;
  let sb = 0;
  let saa = 0;
  let sbb = 0;
  let sab = 0;
  for (let y = 0; y < height; y += stride) {
    const v = y / height;
    for (let x = 0; x < width; x += stride) {
      const u = x / width;
      const px = Math.min(
        maxX,
        Math.max(0, (ox + u * (ax - ox) + v * (bx - ox)) * size),
      );
      const py = Math.min(
        maxY,
        Math.max(0, (oy + u * (ay - oy) + v * (by - oy)) * scan.height),
      );
      const i = px | 0;
      const j = py | 0;
      const s = px - i;
      const t = py - j;
      const k = j * size + i;
      const a =
        (data[k]! * (1 - s) + data[k + 1]! * s) * (1 - t) +
        (data[k + size]! * (1 - s) + data[k + size + 1]! * s) * t;
      const b = clean.data[y * width + x]!;
      n += 1;
      sa += a;
      sb += b;
      saa += a * a;
      sbb += b * b;
      sab += a * b;
    }
  }
  const spread = Math.sqrt((saa - (sa * sa) / n) * (sbb - (sb * sb) / n));
  return spread > 0 ? (sab - (sa * sb) / n) / spread : 0;
}

/**
 * Pose qui rapproche le plus le scan de l'image nette, du grossier au fin.
 * Chaque palier donne les deux images, en gris, à la même taille.
 */
export function alignFace(
  levels: readonly { scan: RawImage; clean: RawImage; step: number }[],
): { pose: FacePose; score: number } {
  let pose: FacePose = IDENTITY;
  let score = 0;
  for (const { scan, clean, step: firstStep } of levels) {
    score = poseScore(scan, clean, pose);
    for (let step = firstStep; step > firstStep / 12;) {
      let moved = false;
      for (let k = 0; k < pose.length; k += 1) {
        for (const delta of [step, -step]) {
          const next = pose.map((value, i) =>
            i === k ? value + delta : value,
          ) as unknown as FacePose;
          const nextScore = poseScore(scan, clean, next);
          if (nextScore > score) {
            score = nextScore;
            pose = next;
            moved = true;
          }
        }
      }
      if (!moved) step /= 2;
    }
  }
  return { pose, score };
}
