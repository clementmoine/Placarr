import { seededRandom } from "@/lib/shared/seededRandom";

/**
 * Motifs de foil dessinés ici, en image SVG répétable. Un motif = quelques
 * formes et leur semis ; les couleurs viennent de l'appelant, pour que le rendu
 * CSS et la texture du shader partagent le même dessin.
 */
export const MOTIF_IDS = [
  "bursts",
  "emblems",
  "emblemsMixed",
  "pinwheels",
  "balls",
  "ballsDeep",
  "bigGlitter",
  "sequins",
  "acidWash",
  "disco",
] as const;
export type MotifId = (typeof MOTIF_IDS)[number];

/** Côté du carreau : la moitié d'une carte large de 500. */
const SIDE = 250;
const CARD = { width: 500, height: 698 } as const;

type Stamp = {
  shape: string;
  x: number;
  y: number;
  size: number;
  turn?: number;
  /** Rang dans les couleurs reçues, ou le fond ; au hasard sinon. */
  color?: number | "background";
  opacity?: number;
};
type Motif = {
  /** Carreau plus grand que `SIDE`, quand le motif ne s'y répète pas. */
  side?: number;
  /** Formes, dans une boîte de -10 à 10. */
  shapes?: Record<string, string>;
  stamps?: (random: () => number) => Stamp[];
  /** Tracé libre, quand une forme répétée ne suffit pas. */
  draw?: (
    random: () => number,
    colors: readonly string[],
    background: string,
  ) => string;
};

const round = (n: number) => +n.toFixed(1);

const polar = (r: number, degrees: number) => {
  const a = (degrees * Math.PI) / 180;
  return `${round(r * Math.cos(a))} ${round(r * Math.sin(a))}`;
};

/** Pales triangulaires, pointe au centre ; `reach` : longueur de chacune. */
function blades(
  count: number,
  start: number,
  half: number,
  reach: (i: number) => number = () => 10,
): string {
  return Array.from({ length: count }, (_, i) => {
    const at = start + (360 * i) / count;
    return `M${polar(1, at)}L${polar(reach(i), at - half)}L${polar(reach(i), at + half)}z`;
  }).join("");
}

function star(points: number, inner: number): string {
  const corners = Array.from({ length: 2 * points }, (_, i) => {
    const a = (Math.PI * i) / points - Math.PI / 2;
    const r = i % 2 ? inner : 10;
    return `${round(r * Math.cos(a))} ${round(r * Math.sin(a))}`;
  });
  return `M${corners.join("L")}z`;
}

/** Cercle ; posé dans une autre forme, il la perce (`evenodd`). */
const circle = (x: number, y: number, r: number) =>
  `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;

/** Carré centré ; posé dans une autre forme, il la perce (`evenodd`). */
const square = (half: number) =>
  `M${-half} ${-half}h${2 * half}v${2 * half}h${-2 * half}z`;

/** Disque à bord festonné. */
function scallop(bumps: number): string {
  const points = Array.from({ length: bumps }, (_, i) =>
    polar(8.6, (360 * i) / bumps),
  );
  return `M${points[0]}${points
    .map((_, i) => `A2.4 2.4 0 0 1 ${points[(i + 1) % bumps]}`)
    .join("")}z`;
}

const DOT = circle(0, 0, 10);
const PLUS = "M-3-10h6v7h7v6h-7v7h-6v-7h-7v-6h7z";
/** Balle de face : deux dômes pleins, une ceinture fine et un bouton cerclé. */
const BALL = `M-10-.7a10 10 0 0 1 20 0h-6.7a3.4 3.4 0 0 0-6.6 0zM-10 .7a10 10 0 0 0 20 0h-6.7a3.4 3.4 0 0 1-6.6 0z${circle(0, 0, 2)}`;

/** Symboles des énergies, dans l'ordre où la rangée imprimée les répète. */
const EMBLEMS = {
  fist: "M-9-8h4v8h-4zM-4.4-9h4v9h-4zM.4-9h4v9h-4zM5-8h4v8h-4zM-9 1h18v4q0 4-4 4h-10q-4 0-4-4zM-3 4.4L4 2V3.6L-3 6z",
  metal:
    "M-5-3.5H5L0 5zM-10-8L-3.5-8V-5.5H-6.5L-5.5-1L-8 .5zM10-8L3.5-8V-5.5H6.5L5.5-1L8 .5zM-4 5.5L0 10L4 5.5L2.4 4.6L0 7.2L-2.4 4.6z",
  moon: "M-4-9.2A10 10 0 1 0 6-8A7 7 0 1 1-4-9.2z",
  leaf: "M0-10C4-6 9-4 8.5 1.5C8 6.5 4 8 1 8V10H-1V8C-4 8-8 6.5-8.5 1.5C-9-4-4-6 0-10zM-.6-5H.6V6H-.6zM1.6-1.5L5.5-3.5V-2.2L1.6-.2zM-1.6-1.5L-5.5-3.5V-2.2L-1.6-.2zM1.6 2.5L5.5 .5V1.8L1.6 3.8zM-1.6 2.5L-5.5 .5V1.8L-1.6 3.8z",
  flame:
    "M0-10C2-5 8-3 8 3C8 8 4 10 0 10C-4 10-8 8-8 3C-8 0-6-2-5-5C-4-3-3-2-2-2C-3-5-2-8 0-10z",
  drop: "M0-10C4-4 8 0 8 4A8 6 0 0 1-8 4C-8 0-4-4 0-10z",
  star: star(6, 4.6),
  bolt: "M3-10L-7 2H-1L-4 10L7-3H1z",
  eye: `M-10 0C-5-7 5-7 10 0C5 7-5 7-10 0z${circle(0, 0, 3.6)}${circle(0, 0, 1.6)}`,
};
const EMBLEM_NAMES = Object.keys(EMBLEMS);

/** Rangées de symboles droits ; une sur deux est décalée d'un demi-pas. */
function emblemRows(columns: number, rows: number, size: number): Stamp[] {
  const step = CARD.width / columns;
  const drop = CARD.width / rows;
  return Array.from({ length: columns * rows }, (_, i) => {
    const row = Math.floor(i / columns);
    const odd = row % 2;
    const kind = (i % columns) + odd * 5;
    return {
      shape: EMBLEM_NAMES[kind % EMBLEM_NAMES.length]!,
      x: ((i % columns) + 0.5 + odd / 2) * step,
      y: (row + 0.5) * drop,
      size,
      color: kind,
    };
  });
}

/**
 * Feux d'artifice : de courts tirets serrés, tous tournés vers le centre le plus
 * proche. Ceux d'un même rayon ont la même couleur, donc s'allument ensemble.
 */
function fireworks(random: () => number, colors: readonly string[]): string {
  const centres = [
    [45, 50],
    [165, 95],
    [85, 185],
    [215, 215],
  ] as const;
  const near = (d: number) => d - SIDE * Math.round(d / SIDE);
  const step = 7;
  const cells = Math.floor(SIDE / step);
  const paths = colors.map(() => "");
  for (let i = 0; i < cells * cells; i += 1) {
    const x = ((i % cells) + random()) * (SIDE / cells);
    const y = (Math.floor(i / cells) + random()) * (SIDE / cells);
    const [dx, dy] = centres
      .map(([cx, cy]) => [near(x - cx), near(y - cy)] as const)
      .reduce((a, b) => (Math.hypot(...a) <= Math.hypot(...b) ? a : b));
    const r = Math.hypot(dx, dy);
    if (r < 5) continue;
    const length = 4 + random() * 4;
    const ray = Math.floor((Math.atan2(dy, dx) / Math.PI + 1) * 14);
    const color = (ray * 5 + Math.floor(random() * 2)) % colors.length;
    paths[color] +=
      `M${round(x)} ${round(y)}l${round((dx / r) * length)} ${round((dy / r) * length)}`;
  }
  return paths
    .map(
      (d, i) =>
        `<path stroke='${colors[i]}' stroke-width='3' fill='none' d='${d}'/>`,
    )
    .join("");
}

/** Places d'une forme dans un carreau répété : la sienne, et l'autre bord. */
const around = (at: number, size: number, side: number) =>
  [at, at - side, at + side].filter((to) => to > -size && to < side + size);

/** Un tracé par couleur : des milliers de formes sans une balise chacune. */
function strokes(
  colors: readonly string[],
  paths: readonly string[],
  width: number,
  cap = "round",
  opacity = 1,
): string {
  return paths
    .map(
      (d, i) =>
        `<path stroke='${colors[i]}' stroke-width='${width}' stroke-linecap='${cap}'${opacity < 1 ? ` opacity='${opacity}'` : ""} fill='none' d='${d}'/>`,
    )
    .join("");
}

/** Grosses paillettes : des disques serrés qui se chevauchent un peu. */
function bigGlitter(random: () => number, colors: readonly string[]): string {
  const cells = 44;
  const size = 7;
  const step = SIDE / cells;
  const paths = colors.map(() => "");
  for (let i = 0; i < cells * cells; i += 1) {
    const x = ((i % cells) + random()) * step;
    const y = (Math.floor(i / cells) + random()) * step;
    const color = Math.floor(random() * colors.length);
    // Un disque coupé par le bord revient de l'autre côté.
    for (const left of around(x, size / 2, SIDE)) {
      for (const top of around(y, size / 2, SIDE)) {
        paths[color] += `M${round(left)} ${round(top)}h.1`;
      }
    }
  }
  return strokes(colors, paths, size);
}

/** Disco : une trame droite de points ovales, chacun à sa couleur. */
function disco(random: () => number, colors: readonly string[]): string {
  const [columns, rows] = [48, 38];
  const paths = colors.map(() => "");
  for (let i = 0; i < columns * rows; i += 1) {
    const x = ((i % columns) + 0.5) * (SIDE / columns);
    const y = (Math.floor(i / columns) + 0.5) * (SIDE / rows) - 0.6;
    paths[Math.floor(random() * colors.length)] +=
      `M${round(x)} ${round(y)}v1.2`;
  }
  return strokes(colors, paths, 4.6);
}

/** Petits carrés d'une carte, d'un bord à l'autre. */
const ACID_CELLS = 80;
/** Joints des carrés : pleins, ils dessinent une grille que la carte n'a pas. */
const ACID_SEAM_OPACITY = 0.25;

/**
 * Acid wash : de petits carrés dont la couleur suit un relief doux, comme les
 * courbes de niveau d'une carte. La lumière y serpente au lieu de clignoter.
 */
function acidWash(
  random: () => number,
  colors: readonly string[],
  background: string,
): string {
  const cells = ACID_CELLS;
  // Des ondes entières sur le carreau : il se répète sans raccord.
  const waves = Array.from({ length: 9 }, (_, i) => ({
    across: Math.round((random() - 0.5) * (3 + i)),
    down: 1 + Math.floor(random() * (2 + i / 2)),
    shift: random() * 2 * Math.PI,
    height: 1 / (1 + i / 3),
  }));
  const colorAt = (column: number, row: number) => {
    const relief = waves.reduce(
      (sum, { across, down, shift, height }) =>
        sum +
        height *
          Math.sin(
            (2 * Math.PI * (across * column + down * row)) / cells + shift,
          ),
      0,
    );
    const turn = (((relief * 0.45) % 1) + 1) % 1;
    return Math.floor(turn * colors.length);
  };
  const paths = colors.map(() => "");
  for (let row = 0; row < cells; row += 1) {
    for (let from = 0; from < cells;) {
      const color = colorAt(from, row);
      let to = from + 1;
      while (to < cells && colorAt(to, row) === color) to += 1;
      paths[color] += `M${from} ${row}h${to - from}`;
      from = to;
    }
  }
  const seams = Array.from(
    { length: cells },
    (_, i) => `M0 ${i}h${cells}M${i} 0v${cells}`,
  ).join("");
  // Tracé en carrés, agrandi d'un coup : des milliers de nombres restent courts.
  return `<g transform='scale(${CARD.width / cells})'><g transform='translate(0 .5)'>${strokes(colors, paths, 1, "butt")}</g>${strokes([background], [seams], 0.2, "butt", ACID_SEAM_OPACITY)}</g>`;
}

/** Écart le plus court entre deux points d'un carreau qui se répète. */
function gap(a: Stamp, b: Stamp): number {
  const along = (d: number) => Math.min(Math.abs(d), SIDE - Math.abs(d));
  return Math.hypot(along(a.x - b.x), along(a.y - b.y));
}

/**
 * Semis au hasard, sans contact, les grandes formes d'abord. `room` < 1 serre
 * des formes qui ne remplissent pas leur cercle.
 */
const scatter =
  (
    count: number,
    [small, large]: readonly [number, number],
    shapes: readonly string[],
    tilt = 0,
    room = 1,
  ) =>
  (random: () => number, placed: readonly Stamp[] = []): Stamp[] => {
    const out: Stamp[] = [];
    for (let i = 0; i < count; i += 1) {
      const size = large - (large - small) * Math.sqrt(i / count);
      for (let tries = 0; tries < 40; tries += 1) {
        const stamp: Stamp = {
          shape: shapes[Math.floor(random() * shapes.length)]!,
          x: random() * SIDE,
          y: random() * SIDE,
          size,
          turn: Math.round((random() - 0.5) * 2 * tilt),
        };
        const free = [...placed, ...out].every(
          (other) => gap(stamp, other) > room * (size + other.size),
        );
        if (free) {
          out.push(stamp);
          break;
        }
      }
    }
    return out;
  };

/** Plusieurs semis : chacun évite les précédents. */
const layers =
  (...parts: ReturnType<typeof scatter>[]) =>
  (random: () => number): Stamp[] =>
    parts.reduce<Stamp[]>((all, part) => [...all, ...part(random, all)], []);

/** Une balle en relief : deux dômes de couleur, un bouton clair, une ombre. */
const deepBall = (ball: Stamp, i: number): Stamp[] => [
  { ...ball, shape: "top", color: i },
  { ...ball, shape: "bottom", color: i + 2 },
  { ...ball, shape: "ring", color: "background" },
  { ...ball, shape: "button", color: i + 1 },
  { ...ball, shape: "shade", color: "background", opacity: 0.5 },
];

const WHEELS = 8;
const MOTIFS: Readonly<Record<MotifId, Motif>> = {
  bursts: { draw: fireworks },
  emblems: {
    side: CARD.width,
    shapes: EMBLEMS,
    stamps: () => emblemRows(11, 10, 17),
  },
  emblemsMixed: {
    shapes: { ...EMBLEMS, dot: DOT },
    stamps: layers(
      scatter(75, [4, 17], EMBLEM_NAMES),
      scatter(150, [0.8, 2.4], ["dot"]),
    ),
  },
  pinwheels: {
    // Dix pales, allumées cinq par cinq ; la plus longue rejoint le coin.
    shapes: {
      a: blades(5, 36, 15, (i) => (i === 0 ? 13.5 : 10)),
      b: blades(5, 0, 15),
    },
    stamps: () =>
      Array.from({ length: 2 * WHEELS * WHEELS }, (_, i) => {
        const cell = i >> 1;
        const step = SIDE / WHEELS;
        return {
          shape: i % 2 ? "b" : "a",
          x: ((cell % WHEELS) + 0.5) * step,
          y: (Math.floor(cell / WHEELS) + 0.5) * step,
          size: step / 2,
          color: i % 2,
        };
      }),
  },
  balls: {
    shapes: { ball: BALL, burst: blades(14, 0, 4) },
    stamps: scatter(30, [9, 27], ["ball", "ball", "ball", "burst", "burst"]),
  },
  ballsDeep: {
    shapes: {
      top: "M-10-1A10 10 0 0 1 10-1Q0 6-10-1z",
      bottom: "M-10 .4Q0 7.4 10 .4A10 10 0 0 1-10 .4z",
      ring: circle(0, 3, 3.4),
      button: circle(0, 3, 2.4),
      shade: "M7.1-7.1A10 10 0 0 1-7.1 7.1A13 13 0 0 0 7.1-7.1z",
      plus: PLUS,
    },
    stamps: (random) => {
      const balls = scatter(18, [14, 32], ["top"], 25)(random);
      const plus = scatter(90, [1.2, 2.4], ["plus"])(random, balls);
      return [...balls.flatMap(deepBall), ...plus];
    },
  },
  bigGlitter: { draw: bigGlitter },
  sequins: {
    shapes: {
      sequin: `${scallop(12)}${square(4)}${square(1.8)}`,
      frame: `${square(8)}${square(4.6)}${square(2)}`,
      stick: "M-9 5Q-9 2 4.5-8.4Q8.6-8.6 9-5Q9-2-4.5 8.4Q-8.6 8.6-9 5z",
      chip: square(8),
    },
    stamps: layers(
      scatter(58, [6.5, 12], ["sequin", "sequin", "frame"], 0, 0.92),
      scatter(75, [6.5, 10], ["stick"], 25, 0.72),
      scatter(90, [2, 4], ["chip"], 0, 0.85),
    ),
  },
  acidWash: { side: CARD.width, draw: acidWash },
  disco: { draw: disco },
};

/** Le dessin d'un carreau : son côté, ses formes et leur semis. */
function motifTile(
  id: MotifId,
  colors: readonly string[],
  background: string,
): { side: number; body: string } {
  const random = seededRandom(20261227);
  const { side = SIDE, shapes = {}, stamps, draw } = MOTIFS[id];
  const defs = Object.entries(shapes)
    .map(([name, d]) => `<path id='${name}' fill-rule='evenodd' d='${d}'/>`)
    .join("");
  const stamped = (stamps?.(random) ?? [])
    .map(({ shape, x, y, size, turn, color, opacity }) => {
      const rank = color ?? Math.floor(random() * colors.length);
      const fill =
        rank === "background" ? background : colors[rank % colors.length]!;
      return around(x, size, side)
        .flatMap((left) =>
          around(y, size, side).map(
            (top) =>
              `<use href='#${shape}' fill='${fill}'${opacity ? ` opacity='${opacity}'` : ""} transform='translate(${round(left)} ${round(top)})${turn ? `rotate(${turn})` : ""}scale(${(size / 10).toFixed(2)})'/>`,
          ),
        )
        .join("");
    })
    .join("");
  return {
    side,
    body: `<defs>${defs}</defs><rect width='${side}' height='${side}' fill='${background}'/>${draw?.(random, colors, background) ?? ""}${stamped}`,
  };
}

/** Côté du carreau d'un motif, pour une carte large de 500. */
export const motifSide = (id: MotifId): number => MOTIFS[id].side ?? SIDE;

/**
 * Carreau SVG. `colors` : une par tirage, chacune s'allume à son tour ;
 * `background` : ce qui reste entre les formes.
 */
export function motifSvg(
  id: MotifId,
  colors: readonly string[],
  background: string,
): string {
  const { side, body } = motifTile(id, colors, background);
  return `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${side} ${side}' width='${side}' height='${side}'>${body}</svg>`;
}

/**
 * Le même motif sur toute une carte (63 x 88), répété dans l'image : un fond CSS
 * répété laisse un trait clair à chaque raccord.
 */
export function motifCardSvg(
  id: MotifId,
  colors: readonly string[],
  background: string,
): string {
  const { side, body } = motifTile(id, colors, background);
  const { width, height } = CARD;
  return `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${width} ${height}' width='${width}' height='${height}'><defs><pattern id='tile' width='${side}' height='${side}' patternUnits='userSpaceOnUse'>${body}</pattern></defs><rect width='${width}' height='${height}' fill='${background}'/><rect width='${width}' height='${height}' fill='url(#tile)'/></svg>`;
}

/** Une image SVG en fond CSS, sans fichier à charger. */
export function svgUrl(svg: string): string {
  return `url("data:image/svg+xml,${svg.replace(/%/g, "%25").replace(/#/g, "%23").replace(/</g, "%3C").replace(/>/g, "%3E")}")`;
}
