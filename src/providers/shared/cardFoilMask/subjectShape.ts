/**
 * De ce que le modèle a vu pour chaque mot à un sujet net : l'objet tenu
 * rejoint le personnage, les coutures se referment, les miettes partent.
 */
import sharp from "sharp";

/** Ce que le modèle a reconnu pour un mot, à la taille de l'illustration. */
export type WordMask = {
  /** Confiance, de 0 à 1. */
  score: number;
  /** 255 sur ce qu'il a reconnu ; entre les deux, il hésite. */
  mask: ArrayLike<number>;
};

/** Confiance à partir de laquelle un mot est tenu pour reconnu. */
export const SURE_SCORE = 0.5;
/**
 * Pour un objet demandé seul, qui occupe toujours l'image : le modèle doute du
 * mot plus que du contour (disques CT à 0,23, bien détourés).
 */
const OBJECT_SCORE = 0.2;
/** En dessous, un objet tenu n'est même pas examiné. */
const FAINT_SCORE = 0.1;
/** Largeur d'illustration sur laquelle les rayons ont été réglés. */
const TUNED_WIDTH = 750;
/** En dessous, sharp ne floute plus rien. */
const MIN_BLUR = 0.6;

const doubts = (level: number) => level > 40 && level < 215;

/** Un objet peu sûr ne compte que s'il explique une hésitation du sujet. */
function explainsDoubt(subject: Float32Array, held: WordMask): boolean {
  if (held.score < FAINT_SCORE) return false;
  let size = 0;
  let explained = 0;
  for (let i = 0; i < subject.length; i += 1) {
    if (held.mask[i]! < 128) continue;
    size += 1;
    if (doubts(subject[i]!)) explained += 1;
  }
  return explained >= 0.25 * size && explained >= 0.01 * subject.length;
}

/** Plages d'un seul tenant, allumées ou éteintes. */
function regions(lit: Uint8Array, width: number, value: 0 | 1): number[][] {
  const seen = new Uint8Array(lit.length);
  const found: number[][] = [];
  for (let start = 0; start < lit.length; start += 1) {
    if (seen[start] || lit[start] !== value) continue;
    const region = [start];
    seen[start] = 1;
    for (let next = 0; next < region.length; next += 1) {
      const i = region[next]!;
      const x = i % width;
      for (const j of [
        x > 0 ? i - 1 : -1,
        x < width - 1 ? i + 1 : -1,
        i - width,
        i + width,
      ]) {
        if (j < 0 || j >= lit.length || seen[j] || lit[j] !== value) continue;
        seen[j] = 1;
        region.push(j);
      }
    }
    found.push(region);
  }
  return found;
}

/** Un symbole de coin pris à tort : petit devant le sujet, et près du bord de la carte. */
const CRUMB_PART = 0.05;
const CRUMB_EDGE = 0.15;

/** Retire de la carte entière les petites taches isolées près de son bord. */
export function dropEdgeCrumbs(
  mask: Uint8Array,
  width: number,
  height: number,
): Uint8Array {
  // Le bord adouci part avec sa tache.
  const lit = mask.map((value) => (value > 0 ? 1 : 0));
  const parts = regions(lit, width, 1);
  const largest = parts.reduce((most, { length }) => Math.max(most, length), 0);
  const kept = Uint8Array.from(mask);
  for (const part of parts) {
    if (part.length >= CRUMB_PART * largest) continue;
    let [x, y] = [0, 0];
    for (const i of part) {
      x += (i % width) / (width * part.length);
      y += Math.floor(i / width) / (height * part.length);
    }
    if (Math.min(x, 1 - x, y, 1 - y) >= CRUMB_EDGE) continue;
    for (const i of part) kept[i] = 0;
  }
  return kept;
}

/**
 * Sujet détouré, 255 dessus, bord adouci ; vide si le modèle n'est pas sûr.
 * `held` à `null` : l'illustration montre un objet, rien n'est tenu.
 */
export async function subjectShape(
  subject: WordMask,
  held: WordMask | null,
  width: number,
  height: number,
): Promise<Uint8Array> {
  const area = width * height;
  if (subject.score < (held ? SURE_SCORE : OBJECT_SCORE)) {
    return new Uint8Array(area);
  }
  const scale = width / TUNED_WIDTH;
  const blurred = (
    level: (i: number) => number,
    radius: number,
  ): Promise<Buffer> =>
    sharp(Buffer.from(Uint8Array.from({ length: area }, (_, i) => level(i))), {
      raw: { width, height, channels: 1 },
    })
      .blur(Math.max(MIN_BLUR, radius * scale))
      .toColourspace("b-w")
      .raw()
      .toBuffer();

  const seen = Float32Array.from(subject.mask);
  if (held && (held.score >= SURE_SCORE || explainsDoubt(seen, held))) {
    for (let i = 0; i < area; i += 1) {
      seen[i] = Math.max(seen[i]!, held.mask[i]!);
    }
  }

  // Une large zone d'hésitation se tranche d'un bloc, pas point par point.
  const [around, doubtful] = await Promise.all([
    blurred((i) => seen[i]!, 7),
    blurred((i) => (doubts(seen[i]!) ? 255 : 0), 9),
  ]);
  for (let i = 0; i < area; i += 1) {
    if (doubtful[i]! > 175) seen[i] = around[i]! > 95 ? 255 : 0;
  }

  // Fermeture : une couture mince entre deux parties disparaît.
  const grown = await blurred((i) => (seen[i]! >= 128 ? 255 : 0), 2.2);
  const outside = await blurred((i) => (grown[i]! > 90 ? 0 : 255), 2.2);
  const lit = Uint8Array.from({ length: area }, (_, i) =>
    seen[i]! >= 128 || (grown[i]! > 90 && outside[i]! < 60) ? 1 : 0,
  );

  const parts = regions(lit, width, 1);
  const largest = parts.reduce((most, { length }) => Math.max(most, length), 0);
  for (const part of parts) {
    if (part.length < 0.004 * largest) for (const i of part) lit[i] = 0;
  }
  for (const hole of regions(lit, width, 0)) {
    if (hole.length < 60 * scale * scale) for (const i of hole) lit[i] = 1;
  }
  return Uint8Array.from(await blurred((i) => lit[i]! * 255, 0.8));
}
