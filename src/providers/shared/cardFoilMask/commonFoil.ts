/**
 * Même reflet posé sur plusieurs cartes : l'éditeur montre chacune sans puis
 * avec lui. Ce reflet n'est pas connu, et il n'éclaire pas partout autant ;
 * une simple différence le confondrait avec la zone brillante. On cherche donc
 * ensemble le reflet commun et, carte par carte, ce qu'elle en laisse passer :
 * `avec = sans + zone × (reflet − sans)`. Calcul pur.
 */

/** Trois plans de couleur, de 0 à 1. */
export type ColorPlanes = readonly [Float32Array, Float32Array, Float32Array];
export type FoilTwin = { plain: ColorPlanes; shiny: ColorPlanes };
export type CommonFoil = {
  /** Zone brillante de chaque carte, de 0 à 1. */
  zones: Float32Array[];
  /** Part de l'écart que le reflet commun explique, au pire des cartes. */
  explained: number;
};

const ROUNDS = 8;
/** Lissages, en pixels : bruit de l'image, contour, force du reflet. */
const NOISE = 1.5;
const EDGE = 3;
const REACH = 25;
/** Le bord porte ses propres reflets : la note ne porte que sur l'intérieur. */
const MARGIN = 0.05;

function blurred(
  plane: Float32Array,
  width: number,
  height: number,
  sigma: number,
): Float32Array {
  const radius = Math.ceil(sigma * 3);
  const kernel = Float32Array.from({ length: radius * 2 + 1 }, (_, i) =>
    Math.exp(-((i - radius) ** 2) / (2 * sigma * sigma)),
  );
  const total = kernel.reduce((sum, value) => sum + value, 0);
  // Une passe floute les lignes et transpose : deux passes remettent à l'endroit.
  const pass = (from: Float32Array, w: number, h: number) => {
    const to = new Float32Array(from.length);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        let sum = 0;
        for (let k = -radius; k <= radius; k += 1) {
          const at = Math.min(w - 1, Math.max(0, x + k));
          sum += from[y * w + at]! * kernel[k + radius]!;
        }
        to[x * h + y] = sum / total;
      }
    }
    return to;
  };
  return pass(pass(plane, width, height), height, width);
}

const clamp = (value: number, max = 1) => Math.min(max, Math.max(0, value));

export function commonFoil(
  twins: readonly FoilTwin[],
  width: number,
  height: number,
): CommonFoil {
  const size = width * height;
  const smooth = (planes: ColorPlanes) =>
    planes.map((plane) => blurred(plane, width, height, NOISE));
  const cards = twins.map(({ plain, shiny }) => ({
    plain: smooth(plain),
    shiny: smooth(shiny),
    zone: new Float32Array(size),
  }));
  const foil = [0, 1, 2].map(() => new Float32Array(size));

  for (let i = 0; i < size; i += 1) {
    // Départ : les cartes qui changent le plus montrent le mieux le reflet.
    const weights = cards.map(({ plain, shiny }) =>
      foil.reduce((sum, _, c) => sum + (shiny[c]![i]! - plain[c]![i]!) ** 2, 0),
    );
    const total = weights.reduce((sum, value) => sum + value, 1e-6);
    foil.forEach((plane, c) => {
      plane[i] =
        cards.reduce((sum, { plain, shiny }, n) => {
          const from = plain[c]![i]!;
          return sum + weights[n]! * (from + 1.6 * (shiny[c]![i]! - from));
        }, 0) / total;
    });
    for (let round = 0; round < ROUNDS; round += 1) {
      const top = [0, 0, 0];
      let bottom = 0.02;
      for (const { plain, shiny, zone } of cards) {
        let shared = 0;
        let reach = 0.01;
        for (let c = 0; c < 3; c += 1) {
          const toFoil = foil[c]![i]! - plain[c]![i]!;
          shared += (shiny[c]![i]! - plain[c]![i]!) * toFoil;
          reach += toFoil * toFoil;
        }
        const lit = clamp(shared / reach);
        zone[i] = lit;
        bottom += lit * lit;
        for (let c = 0; c < 3; c += 1) {
          top[c]! += lit * (shiny[c]![i]! - (1 - lit) * plain[c]![i]!);
        }
      }
      for (let c = 0; c < 3; c += 1) foil[c]![i] = clamp(top[c]! / bottom, 1.2);
    }
  }

  const [marginX, marginY] = [width * MARGIN, height * MARGIN];
  const explained = cards.map(({ plain, shiny, zone }) => {
    let left = 0;
    let all = 1e-6;
    for (let i = 0; i < size; i += 1) {
      const [x, y] = [i % width, Math.floor(i / width)];
      if (x < marginX || x >= width - marginX) continue;
      if (y < marginY || y >= height - marginY) continue;
      for (let c = 0; c < 3; c += 1) {
        const change = shiny[c]![i]! - plain[c]![i]!;
        all += change * change;
        left += (change - zone[i]! * (foil[c]![i]! - plain[c]![i]!)) ** 2;
      }
    }
    return 1 - left / all;
  });

  // Force du reflet en chaque point : ce que les cartes les plus claires en
  // montrent autour de lui. La seconde évite de suivre une seule carte.
  const soft = cards.map(({ zone }) => blurred(zone, width, height, EDGE));
  const strength = blurred(
    Float32Array.from({ length: size }, (_, i) => {
      const values = soft.map((zone) => zone[i]!).sort((a, b) => b - a);
      return values[1] ?? values[0] ?? 0;
    }),
    width,
    height,
    REACH,
  );
  return {
    zones: soft.map((zone) =>
      zone.map((value, i) => clamp(value / (strength[i]! + 0.02))),
    ),
    explained: Math.min(...explained),
  };
}
