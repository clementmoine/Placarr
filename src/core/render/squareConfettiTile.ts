import { confettiShard } from "@/core/render/confettiShard";
import { svgUrl } from "@/core/render/motifTile";
import { seededRandom } from "@/lib/shared/seededRandom";

const SIDE = 250;
const FLAKES = 1100;
const MIN_FLAKE = 11;
const FLAKE_SPREAD = 7;
/** Teintes tirées ; leur écart décide quand chaque paillette s'allume. */
const HUES = 12;
const LIGHTS = [34, 56, 80];

/**
 * Éclats de confettis en image SVG répétable, dessinée ici : aucun fichier à
 * charger. Une paillette qui dépasse le bord revient de l'autre côté.
 */
export function squareConfettiTile(): string {
  const random = seededRandom(20261226);
  const pick = (max: number) => Math.floor(random() * max);
  const paths = new Map<string, string>();
  for (let n = 0; n < FLAKES; n += 1) {
    const hue = (360 / HUES) * pick(HUES);
    const color = `hsl(${hue} 60% ${LIGHTS[pick(LIGHTS.length)]}%)`;
    const w = MIN_FLAKE + pick(FLAKE_SPREAD);
    const h = MIN_FLAKE + pick(FLAKE_SPREAD);
    const x = pick(SIDE);
    const y = pick(SIDE);
    const [start, ...rest] = confettiShard(random, w, h);
    let [px, py] = start!;
    let edges = "";
    for (const [nx, ny] of rest) {
      edges += `l${nx - px} ${ny - py}`;
      [px, py] = [nx, ny];
    }
    let d = paths.get(color) ?? "";
    for (const left of x + w > SIDE ? [x, x - SIDE] : [x]) {
      for (const top of y + h > SIDE ? [y, y - SIDE] : [y]) {
        d += `M${left + start![0]} ${top + start![1]}${edges}z`;
      }
    }
    paths.set(color, d);
  }
  const body = [...paths]
    .map(([color, d]) => `<path fill='${color}' d='${d}'/>`)
    .join("");
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${SIDE} ${SIDE}' width='${SIDE}' height='${SIDE}'><rect width='${SIDE}' height='${SIDE}' fill='#888'/>${body}</svg>`;
  return svgUrl(svg);
}
