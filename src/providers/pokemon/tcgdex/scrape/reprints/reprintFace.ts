/**
 * Face et masque d'une réimpression dont le foil n'existe pas chez l'éditeur
 * numérique : l'image nette de la même illustration, le numéro repris du scan,
 * et les zones brillantes mesurées sur le scan.
 */
import type { RawImage } from "./faceAlign";

/** Gauche, haut, droite, bas, en fraction de la face. */
export type FaceBox = readonly [number, number, number, number];

const luma = (data: ArrayLike<number>, i: number) =>
  0.299 * data[3 * i]! + 0.587 * data[3 * i + 1]! + 0.114 * data[3 * i + 2]!;

/** Clarté du masque reverse au-delà de laquelle un pixel est du cadre. */
const FRAME_LEVEL = 60;

const clampByte = (value: number) => Math.max(0, Math.min(255, value));

function median(values: number[]): number {
  values.sort((a, b) => a - b);
  return values[values.length >> 1] ?? 0;
}

/**
 * Écart d'encre entre l'image nette et le scan redressé, 0 à 255. Sous une
 * encre translucide le foil assombrit le scan ; l'encre opaque (Pokémon, texte)
 * garde sa teinte. `reference` : zone d'encre opaque, pour l'exposition.
 */
export function foilInkGap(
  clean: RawImage,
  scan: RawImage,
  reference: FaceBox,
): Uint8Array {
  const { width, height } = clean;
  const gains = [0, 1, 2].map((c) => {
    let wanted = 0;
    let seen = 0;
    for (
      let y = Math.floor(reference[1] * height);
      y < reference[3] * height;
      y += 1
    ) {
      for (
        let x = Math.floor(reference[0] * width);
        x < reference[2] * width;
        x += 1
      ) {
        wanted += clean.data[3 * (y * width + x) + c]!;
        seen += scan.data[3 * (y * width + x) + c]!;
      }
    }
    return seen > 0 ? wanted / seen : 1;
  });
  const out = new Uint8Array(width * height);
  for (let i = 0; i < out.length; i += 1) {
    let ink = 0;
    let seen = 0;
    for (let c = 0; c < 3; c += 1) {
      ink += clean.data[3 * i + c]!;
      seen += Math.min(255, scan.data[3 * i + c]! * gains[c]!);
    }
    out[i] = clampByte((408 * (ink - seen)) / (ink + 40));
  }
  return out;
}

/**
 * Masque de foil : l'écart d'encre, moyenné entre pixels voisins de même
 * couleur, pour que son bord suive le dessin et non le grain du scan.
 */
export function foilMaskFromGap(clean: RawImage, gap: Uint8Array): Uint8Array {
  const { width, height, data } = clean;
  const radius = 14;
  const near = Float64Array.from({ length: 2 * radius * radius + 1 }, (_, d) =>
    Math.exp(-d / 160),
  );
  const alike = Float64Array.from({ length: 3 * 255 + 1 }, (_, d) =>
    Math.exp(-(d * d) / 1800),
  );
  const out = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x;
      let sum = 0;
      let weight = 0;
      for (let dy = -radius; dy <= radius; dy += 2) {
        for (let dx = -radius; dx <= radius; dx += 2) {
          const px = x + dx;
          const py = y + dy;
          if (px < 0 || py < 0 || px >= width || py >= height) continue;
          const j = py * width + px;
          const color =
            Math.abs(data[3 * i]! - data[3 * j]!) +
            Math.abs(data[3 * i + 1]! - data[3 * j + 1]!) +
            Math.abs(data[3 * i + 2]! - data[3 * j + 2]!);
          const w = alike[color]! * near[dx * dx + dy * dy]!;
          sum += w * gap[j]!;
          weight += w;
        }
      }
      out[i] = clampByte(((sum / weight - 38) / 37) * 255);
    }
  }
  return out;
}

/** Bouche les entailles plus étroites que `2 × radius` pixels. */
function closeGaps(
  mask: Uint8Array,
  width: number,
  height: number,
  radius: number,
): Uint8Array {
  const pass = (
    input: Uint8Array,
    stride: number,
    keep: (a: number, b: number) => number,
  ) => {
    const out = new Uint8Array(input.length);
    const size = stride === 1 ? width : height;
    for (let i = 0; i < input.length; i += 1) {
      const at = stride === 1 ? i % width : Math.floor(i / width);
      const from = Math.max(-radius, -at);
      const to = Math.min(radius, size - 1 - at);
      let value = input[i]!;
      for (let d = from; d <= to; d += 1) {
        value = keep(value, input[i + d * stride]!);
      }
      out[i] = value;
    }
    return out;
  };
  const grown = pass(pass(mask, 1, Math.max), width, Math.max);
  return pass(pass(grown, 1, Math.min), width, Math.min);
}

/** Efface sur place les taches de moins de `minArea` pixels. */
function erasePatches(mask: Uint8Array, width: number, minArea: number): void {
  const visited = new Uint8Array(mask.length);
  for (let start = 0; start < mask.length; start += 1) {
    if (visited[start]) continue;
    const kind = mask[start]!;
    const patch = [start];
    visited[start] = 1;
    for (let k = 0; k < patch.length; k += 1) {
      const i = patch[k]!;
      const x = i % width;
      for (const next of [
        x > 0 ? i - 1 : -1,
        x < width - 1 ? i + 1 : -1,
        i - width,
        i + width,
      ]) {
        if (next < 0 || next >= mask.length || visited[next]) continue;
        if (mask[next] !== kind) continue;
        visited[next] = 1;
        patch.push(next);
      }
    }
    if (patch.length < minArea) for (const i of patch) mask[i] = 255 - kind;
  }
}

/**
 * Nettoie le masque : écarte ce que `frame` couvre (cadre et texte, d'après le
 * masque reverse du client), puis efface les taches et bouche les trous plus
 * petits que `minArea` pixels. Le bord de la carte est comblé plus largement : il
 * brille partout, sauf sous l'étiquette et le médaillon, bien plus grands.
 */
export function cleanMask(
  mask: Uint8Array,
  frame: Uint8Array | null,
  width: number,
  minArea: number,
): Uint8Array {
  const height = mask.length / width;
  const lit = Uint8Array.from(mask, (value) => (value >= 128 ? 255 : 0));
  const inside = closeGaps(lit, width, height, Math.round(width * 0.004));
  const border = closeGaps(lit, width, height, Math.round(width * 0.02));
  const band = Math.round(width * 0.036);
  const out = inside.map((value, i) => {
    if ((frame?.[i] ?? 0) > FRAME_LEVEL) return 0;
    const x = i % width;
    const y = Math.floor(i / width);
    const edge = Math.min(x, y, width - 1 - x, height - 1 - y);
    return edge < band ? border[i]! : value;
  });
  erasePatches(out, width, minArea);
  return out;
}

/**
 * Zones d'un masque officiel. Ses gris dosent le foil de l'éditeur et son noir
 * n'est pas nul : la réimpression, elle, brille à pleine force là où il y a du
 * foil et nulle part ailleurs.
 */
export function officialZones(mask: ArrayLike<number>): Uint8Array {
  return Uint8Array.from(mask, (value) => clampByte((value - 48) * 4));
}

/**
 * Crédibilité d'un masque, de -1 à 1 : le foil couvre le bord de la carte et
 * jamais le cadre de texte. Un scan sans reflet donne un masque vide, une photo
 * mal exposée un masque qui bave sur le texte.
 */
export function maskCredibility(
  mask: Uint8Array,
  width: number,
  height: number,
  textBox: FaceBox,
): number {
  const [left, top, right, bottom] = textBox;
  let edge = 0;
  let edgePixels = 0;
  let text = 0;
  let textPixels = 0;
  for (let y = 0; y < height; y += 1) {
    const v = y / height;
    for (let x = 0; x < width; x += 1) {
      const u = x / width;
      const value = mask[y * width + x]! / 255;
      // Côtés seulement : les coins arrondis du scan montrent le papier.
      if ((u < 0.03 || u > 0.97) && v > 0.1 && v < 0.9) {
        edge += value;
        edgePixels += 1;
      } else if (u >= left && u < right && v >= top && v < bottom) {
        text += value;
        textPixels += 1;
      }
    }
  }
  return edge / Math.max(1, edgePixels) - (10 * text) / Math.max(1, textPixels);
}

/**
 * Masque officiel d'une version tamponnée de la même illustration : là où les
 * deux faces diffèrent, il parle du tampon. Reprend le point sûr le plus proche.
 */
export function withoutStamp(
  mask: Uint8Array,
  face: RawImage,
  stamped: RawImage,
  /** Ce que les scans disent d'un pixel, s'ils en disent quelque chose. */
  measured: (i: number) => number | undefined = () => undefined,
): Uint8Array {
  const { width, height } = face;
  const differs = new Uint8Array(width * height);
  const reach = 3;
  for (let i = 0; i < differs.length; i += 1) {
    let gap = 0;
    for (let c = 0; c < 3; c += 1) {
      gap += Math.abs(face.data[3 * i + c]! - stamped.data[3 * i + c]!);
    }
    if (gap < 90) continue;
    const x = i % width;
    const y = Math.floor(i / width);
    for (let dy = -reach; dy <= reach; dy += 1) {
      for (let dx = -reach; dx <= reach; dx += 1) {
        const px = x + dx;
        const py = y + dy;
        if (px < 0 || py < 0 || px >= width || py >= height) continue;
        differs[py * width + px] = 1;
      }
    }
  }
  const out = Uint8Array.from(mask);
  for (let i = 0; i < out.length; i += 1) {
    const value = differs[i] ? measured(i) : undefined;
    if (value === undefined) continue;
    out[i] = value;
    differs[i] = 0;
  }
  let front: number[] = [];
  for (let i = 0; i < differs.length; i += 1) if (!differs[i]) front.push(i);
  if (front.length === 0) return out;
  while (front.length > 0) {
    const next: number[] = [];
    for (const i of front) {
      const x = i % width;
      for (const j of [
        x > 0 ? i - 1 : -1,
        x < width - 1 ? i + 1 : -1,
        i - width,
        i + width,
      ]) {
        if (j < 0 || j >= out.length || !differs[j]) continue;
        differs[j] = 0;
        out[j] = out[i]!;
        next.push(j);
      }
    }
    front = next;
  }
  return out;
}

/**
 * La carte a-t-elle une pastille d'évolution ? Elle coupe le haut du cadre à
 * gauche de la fenêtre : le masque reverse y est noir, puis reprend plus bas.
 */
export function hasStageMedallion(
  frame: ArrayLike<number>,
  width: number,
  window: FaceBox,
): boolean {
  const height = frame.length / width;
  const mean = (top: number, bottom: number) => {
    let sum = 0;
    let count = 0;
    for (let y = Math.round(top * height); y < bottom * height; y += 1) {
      for (
        let x = Math.round((window[0] - 0.035) * width);
        x < (window[0] - 0.017) * width;
        x += 1
      ) {
        sum += frame[y * width + x]!;
        count += 1;
      }
    }
    return sum / Math.max(1, count);
  };
  return mean(0.125, 0.15) < 0.6 * mean(0.2, 0.4);
}

/** Retire du foil la pastille d'évolution et son bandeau, imprimés opaques. */
export function coverStage(
  mask: Uint8Array,
  width: number,
  stage: {
    medallion: readonly [number, number, number];
    bannerBottom: number;
  },
): Uint8Array {
  const height = mask.length / width;
  const [cx, cy, radius] = stage.medallion;
  return mask.map((value, i) => {
    const x = i % width;
    const y = Math.floor(i / width);
    if (y < stage.bannerBottom * height) return 0;
    const away = Math.hypot(x - cx * width, y - cy * height);
    return away < radius * width ? 0 : value;
  });
}

/**
 * Reprend un numéro seul, d'une seule encre : noire, ou blanche sur une carte
 * sombre. Un reflet ou le filigrane d'un site ombre le papier par plaques, donc
 * le fond se lit autour de chaque pixel.
 */
export function transplantDigits(
  clean: RawImage,
  scan: RawImage,
  box: FaceBox,
): Uint8Array {
  const { width, height } = clean;
  const x0 = Math.round(box[0] * width);
  const y0 = Math.round(box[1] * height);
  const x1 = Math.round(box[2] * width);
  const y1 = Math.round(box[3] * height);
  const shades: number[] = [];
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1)
      shades.push(luma(clean.data, y * width + x));
  }
  // L'encre de l'ancien numéro : l'extrême le plus loin du papier.
  shades.sort((a, b) => a - b);
  const shade = (share: number) => shades[Math.floor(shades.length * share)]!;
  const light = shade(0.99) - shade(0.5) > shade(0.5) - shade(0.01);
  const paperAt = (x: number, y: number) => {
    const near: number[] = [];
    for (let v = Math.max(y0, y - 9); v < Math.min(y1, y + 10); v += 2) {
      for (let u = Math.max(x0, x - 16); u < Math.min(x1, x + 17); u += 2) {
        near.push(luma(scan.data, v * width + u));
      }
    }
    near.sort((a, b) => a - b);
    return near[Math.floor(near.length * (light ? 0.3 : 0.7))]!;
  };
  const gaps: number[] = [];
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const gap = luma(scan.data, y * width + x) - paperAt(x, y);
      gaps.push(light ? gap : -gap);
    }
  }
  // Le trait le plus marqué donne l'encre pleine ; le grain reste au papier.
  const full = [...gaps].sort((a, b) => a - b)[
    Math.floor(gaps.length * 0.985)
  ]!;
  const rows = [
    inkRow(clean, y0 - 1, x0, x1),
    inkRow(clean, y1, x0, x1),
  ] as const;
  const out = Uint8Array.from(clean.data);
  let k = 0;
  for (let y = y0; y < y1; y += 1) {
    const t = (y - y0) / Math.max(1, y1 - 1 - y0);
    for (let x = x0; x < x1; x += 1, k += 1) {
      const share = (gaps[k]! / Math.max(1, full) - 0.3) / 0.5;
      const alpha = Math.max(0, Math.min(1, share));
      for (let c = 0; c < 3; c += 1) {
        const paper = rows[0][x - x0]![c]! * (1 - t) + rows[1][x - x0]![c]! * t;
        out[3 * (y * width + x) + c] = Math.round(
          paper * (1 - alpha) + (light ? 255 : 0) * alpha,
        );
      }
    }
  }
  return out;
}

/** Lisibilité d'une zone imprimée : l'écart entre son noir et son blanc. */
export function printContrast(scan: RawImage, box: FaceBox): number {
  const { width, height } = scan;
  const lumas: number[] = [];
  for (let y = Math.round(box[1] * height); y < box[3] * height; y += 1) {
    for (let x = Math.round(box[0] * width); x < box[2] * width; x += 1) {
      lumas.push(luma(scan.data, y * width + x));
    }
  }
  lumas.sort((a, b) => a - b);
  const at = (share: number) => lumas[Math.floor(lumas.length * share)] ?? 0;
  return at(0.995) - at(0.02);
}

/** Encre de fond d'une rangée, lissée : la médiane autour de chaque colonne. */
function inkRow(image: RawImage, y: number, x0: number, x1: number) {
  const row: [number, number, number][] = [];
  for (let x = x0; x < x1; x += 1) {
    const rgb = [0, 1, 2].map((c) => {
      const near: number[] = [];
      for (let dx = -8; dx <= 8; dx += 1) {
        for (let dy = -1; dy <= 1; dy += 1) {
          near.push(image.data[3 * ((y + dy) * image.width + x + dx) + c]!);
        }
      }
      return median(near);
    });
    row.push(rgb as [number, number, number]);
  }
  return row;
}

/**
 * Remplace le numéro de l'image nette par celui du scan. Le numéro est noir et
 * blanc sur encre unie : seule la clarté du scan est reprise, sur l'encre de
 * l'image nette, pour ne coller ni sa teinte ni son grain.
 */
export function transplantNumber(
  clean: RawImage,
  scan: RawImage,
  box: FaceBox,
): Uint8Array {
  const { width, height } = clean;
  const x0 = Math.round(box[0] * width);
  const y0 = Math.round(box[1] * height);
  const x1 = Math.round(box[2] * width);
  const y1 = Math.round(box[3] * height);
  const rows = [clean, scan].map((image) => [
    inkRow(image, y0 - 1, x0, x1),
    inkRow(image, y1, x0, x1),
  ]);
  const lumas: number[] = [];
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) lumas.push(luma(scan.data, y * width + x));
  }
  lumas.sort((a, b) => a - b);
  const black = lumas[Math.floor(lumas.length * 0.02)] ?? 0;
  const white = lumas[Math.floor(lumas.length * 0.995)] ?? 255;

  const out = Uint8Array.from(clean.data);
  for (let y = y0; y < y1; y += 1) {
    const t = (y - y0) / Math.max(1, y1 - 1 - y0);
    for (let x = x0; x < x1; x += 1) {
      const k = x - x0;
      const ink = (image: number, c: number) =>
        rows[image]![0]![k]![c]! * (1 - t) + rows[image]![1]![k]![c]! * t;
      const paper = 0.299 * ink(1, 0) + 0.587 * ink(1, 1) + 0.114 * ink(1, 2);
      const seen = luma(scan.data, y * width + x);
      const i = 3 * (y * width + x);
      for (let c = 0; c < 3; c += 1) {
        const base = ink(0, c);
        const value =
          seen <= paper
            ? base *
              Math.max(0, (seen - black) / Math.max(1, paper * 0.94 - black))
            : base +
              (255 - base) *
                Math.max(
                  0,
                  (seen - paper * 1.12) / Math.max(1, white - paper * 1.12),
                );
        out[i + c] = Math.round(
          clampByte(seen <= paper ? Math.min(base, value) : value),
        );
      }
    }
  }
  return out;
}
