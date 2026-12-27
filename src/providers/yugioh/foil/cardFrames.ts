/**
 * Mises en page d'une carte Yu-Gi-Oh!, mesurées le 2026-12-27 dans le cadre
 * commun des masques (600 × 825). Une carte est plus étroite (59 × 86 mm) : le
 * masque est étiré avec elle à l'affichage, les cercles sont donc des ellipses.
 *
 * YGOPRODeck remonte chaque carte dans le gabarit actuel, même celles de 2002 ;
 * ses images sont au pixel. Les scans français tombent à 1,5 % près sur les
 * mêmes repères (détail : `docs/backlog/2026-12-27-masques-yugioh.md`).
 */
import {
  type Ellipse,
  MASK_FRAME,
  type PixelBox,
} from "@/providers/shared/cardFoilMask/foilMask";

import type { FoilZone, FoilZones } from "./rarityZones";

export type CardFrame = "standard" | "former" | "pendulum" | "link";
/** Étoiles de niveau depuis la droite, de rang depuis la gauche. */
export type Stars = { count: number; fromLeft?: boolean };

type Point = readonly [number, number];
type Triangle = readonly [Point, Point, Point];
type Shape = (x: number, y: number) => boolean;
type FrameSpec = {
  /** Illustration, puis bord extérieur de son filet. */
  art: PixelBox;
  artBorder: PixelBox;
  attribute: Ellipse;
  /** Première étoile, puis pas jusqu'à la suivante. */
  level: { first: Ellipse; step: number };
  rank?: { first: Ellipse; step: number };
  /** Boîte de texte, filet compris, puis l'intérieur. */
  lore: PixelBox;
  loreInside: PixelBox;
  /** Bord de la carte : tout ce qui est dehors. */
  body: PixelBox;
  scales?: readonly PixelBox[];
  pendulumBox?: PixelBox;
  arrows?: readonly Triangle[];
};

const STANDARD: FrameSpec = {
  art: [71, 150, 529, 581],
  artBorder: [63, 142, 537, 589],
  attribute: [529, 63, 27, 28],
  level: { first: [522, 119, 18, 19], step: -38.7 },
  rank: { first: [80, 120, 18, 19], step: 39.9 },
  lore: [32, 611, 567, 782],
  loreInside: [43, 622, 556, 771],
  body: [20, 18, 580, 807],
};

export const CARD_FRAMES: Record<CardFrame, FrameSpec> = {
  standard: STANDARD,
  /** Cartes imprimées avant *Duelist Revolution*. */
  former: {
    art: [84, 181, 516, 587],
    artBorder: [71, 167, 529, 597],
    attribute: [513, 77, 28, 29],
    level: { first: [511, 140, 19, 20], step: -42 },
    lore: [46, 622, 554, 785],
    loreInside: [56, 632, 544, 775],
    body: [17, 17, 583, 807],
  },
  pendulum: {
    ...STANDARD,
    art: [38, 147, 562, 513],
    artBorder: [32, 141, 568, 519],
    scales: [
      [42, 522, 80, 605],
      [520, 522, 558, 605],
    ],
    pendulumBox: [32, 513, 568, 612],
  },
  link: {
    ...STANDARD,
    arrows: [
      // Coins, puis milieux des quatre côtés.
      [
        [47, 128],
        [106, 128],
        [47, 186],
      ],
      [
        [553, 128],
        [494, 128],
        [553, 186],
      ],
      [
        [47, 606],
        [106, 606],
        [47, 547],
      ],
      [
        [553, 606],
        [494, 606],
        [553, 547],
      ],
      [
        [300, 118],
        [248, 152],
        [352, 152],
      ],
      [
        [300, 614],
        [248, 580],
        [352, 580],
      ],
      [
        [39, 366],
        [73, 315],
        [73, 417],
      ],
      [
        [561, 366],
        [527, 315],
        [527, 417],
      ],
    ],
  },
};

/** *Duelist Revolution* : bandeau du nom et illustration remontent. */
const STANDARD_FROM = "2010-08-17";

/**
 * Cadre de l'image montrée. `template` : image remontée dans le gabarit actuel,
 * l'âge de la carte ne compte plus. `null` quand rien ne permet de trancher.
 */
export function frameOf(card: {
  /** Sorte YGOPRODeck : `effect`, `xyz_pendulum`, `link`… */
  kind: string | null;
  date: string | null;
  template: boolean;
}): CardFrame | null {
  const kinds = card.kind?.split("_") ?? [];
  if (!kinds.length || kinds.includes("skill")) return null;
  if (kinds.includes("pendulum")) return "pendulum";
  if (kinds.includes("link")) return "link";
  if (card.template) return "standard";
  if (!card.date) return null;
  return card.date < STANDARD_FROM ? "former" : "standard";
}

const box =
  ([left, top, right, bottom]: PixelBox): Shape =>
  (x, y) =>
    x >= left && x < right && y >= top && y < bottom;
const ring = (outer: PixelBox, inner: PixelBox): Shape => {
  const [isOuter, isInner] = [box(outer), box(inner)];
  return (x, y) => isOuter(x, y) && !isInner(x, y);
};
const ellipse =
  ([cx, cy, rx, ry]: Ellipse): Shape =>
  (x, y) =>
    ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1;
const triangle = ([a, b, c]: Triangle): Shape => {
  const side = ([ax, ay]: Point, [bx, by]: Point, x: number, y: number) =>
    (bx - ax) * (y - ay) - (by - ay) * (x - ax);
  return (x, y) => {
    const sides = [side(a, b, x, y), side(b, c, x, y), side(c, a, x, y)];
    return sides.every((s) => s >= 0) || sides.every((s) => s <= 0);
  };
};
const CARD: PixelBox = [0, 0, MASK_FRAME.width, MASK_FRAME.height];

function starShapes(spec: FrameSpec, stars: Stars | null): Shape[] {
  const row = stars?.fromLeft ? spec.rank : spec.level;
  if (!stars || !row) return [];
  const [cx, cy, rx, ry] = row.first;
  return Array.from({ length: stars.count }, (_, i) =>
    ellipse([cx + i * row.step, cy, rx, ry]),
  );
}

function shapesOf(
  spec: FrameSpec,
  zone: FoilZone,
  stars: Stars | null,
): Shape[] {
  switch (zone) {
    case "surface":
      return [box(CARD)];
    case "art":
      return [box(spec.art)];
    case "artBorder":
      return [ring(spec.artBorder, spec.art)];
    case "attribute":
    case "spellIcon":
      return [ellipse(spec.attribute)];
    case "levels":
      return starShapes(spec, stars);
    case "lore":
      return [box(spec.loreInside)];
    case "loreBorder":
      return [ring(spec.lore, spec.loreInside)];
    case "cardBorder":
      return [ring(CARD, spec.body)];
    case "scales":
      return (spec.scales ?? []).map(box);
    case "pendulumBox":
      return spec.pendulumBox ? [box(spec.pendulumBox)] : [];
    case "linkArrows":
      return (spec.arrows ?? []).map(triangle);
    // Propre à chaque carte : `nameOn`.
    case "name":
      return [];
  }
}

/** Masque d'une mise en page dans le cadre commun, 255 sur le foil. */
export function drawFoil(
  frame: CardFrame,
  { lit, matte = [] }: FoilZones,
  stars: Stars | null,
): Uint8Array {
  const spec = CARD_FRAMES[frame];
  const shapes = (zones: readonly FoilZone[]) =>
    zones.flatMap((zone) => shapesOf(spec, zone, stars));
  const [on, off] = [shapes(lit), shapes(matte)];
  const { width, height } = MASK_FRAME;
  return Uint8Array.from({ length: width * height }, (_, i) => {
    const x = i % width;
    const y = Math.floor(i / width);
    const inside = (shape: Shape) => shape(x, y);
    return on.some(inside) && !off.some(inside) ? 255 : 0;
  });
}

/** Bandeau du nom dans le gabarit actuel, sans son filet ni l'attribut. */
export const NAME_BAND: PixelBox = [41, 40, 498, 90];
/** Sortes imprimées en blanc ; les autres le sont en noir. */
const WHITE_NAMES = new Set(["spell", "trap", "xyz", "link"]);
/** Encre : du premier niveau où elle paraît à celui où elle est pleine. */
const WHITE_INK = [150, 215] as const;
const BLACK_INK = [80, 30] as const;
/** Part du bandeau qu'un nom couvre, au moins et au plus. */
const NAME_SHARE = [0.002, 0.35] as const;

/**
 * Nom détouré sur le bandeau (RVB), 255 sur les lettres. Le gabarit imprime un
 * noir ou un blanc francs sur un fond coloré : un seuil suffit. `null` si ce
 * qu'il trouve n'a pas la taille d'un nom.
 */
export function nameOn(
  band: ArrayLike<number>,
  kind: string,
): Uint8Array | null {
  const white = kind.split("_").some((part) => WHITE_NAMES.has(part));
  const [from, full] = white ? WHITE_INK : BLACK_INK;
  const name = Uint8Array.from({ length: band.length / 3 }, (_, i) => {
    const rgb = [band[i * 3]!, band[i * 3 + 1]!, band[i * 3 + 2]!];
    const level = white ? Math.min(...rgb) : Math.max(...rgb);
    const ink = (level - from) / (full - from);
    return Math.round(255 * Math.min(1, Math.max(0, ink)));
  });
  const share = name.reduce((sum, ink) => sum + ink, 0) / 255 / name.length;
  return share >= NAME_SHARE[0] && share <= NAME_SHARE[1] ? name : null;
}
