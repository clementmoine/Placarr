/**
 * Cadre de l'étiquette dans la photo d'une cartouche entière.
 *
 * Les sources ne cadrent pas leurs photos pareil (coque plus ou moins large,
 * rebord en creux, marge transparente) : un recadrage fixe laissait une
 * seconde coque dans l'autocollant du modèle 3D. On lit donc l'image :
 * - une ligne (ou colonne) de coque est unie — les biseaux d'une coque
 *   courent parallèles à ses bords — et de la couleur de la coque, prise en
 *   médiane sur ses lignes extérieures ;
 * - une ligne d'étiquette a du grain (art, texte) ou une autre couleur
 *   (aplat, bandeau blanc, bande du code) ;
 * - depuis chaque bord, l'étiquette commence où une nette majorité d'une
 *   fenêtre de lignes lui appartient (une encoche moulée n'y suffit pas).
 *
 * Seuil absolu bas, aucune liste de couleurs ni de sources. `null` quand
 * l'image ne se lit pas ainsi : l'appelant garde alors son cadrage par défaut.
 */

export type LabelCrop = {
  left: number;
  top: number;
  width: number;
  height: number;
};

type Pixels = {
  data: Uint8ClampedArray;
  width: number;
  height: number;
};

/**
 * Grain d'une ligne d'art (écart-type RVB). Un relief moulé de la coque
 * (encoche, flèche) reste en dessous ; un aplat de l'étiquette est repéré par
 * sa couleur, pas par son grain.
 */
const LABEL_TEXTURE_STDDEV = 25;
/** Écart de couleur au-delà duquel une ligne unie n'est pas la coque. */
const SHELL_COLOR_TOLERANCE = 30;
/** Les lignes sont mesurées sur la partie centrale, loin des coins. */
const CENTER_FROM = 0.3;
const CENTER_TO = 0.7;

type Line = { opaque: boolean; mean: [number, number, number]; std: number };

function measureLines(pixels: Pixels, alongRows: boolean): Line[] {
  const { data, width, height } = pixels;
  const count = alongRows ? height : width;
  const span = alongRows ? width : height;
  const from = Math.floor(span * CENTER_FROM);
  const to = Math.ceil(span * CENTER_TO);
  const lines: Line[] = [];
  for (let a = 0; a < count; a++) {
    const sum = [0, 0, 0];
    const squares = [0, 0, 0];
    let samples = 0;
    for (let b = from; b < to; b++) {
      const offset = alongRows ? (a * width + b) * 4 : (b * width + a) * 4;
      if (data[offset + 3] < 128) continue;
      for (let c = 0; c < 3; c++) {
        sum[c] += data[offset + c];
        squares[c] += data[offset + c] ** 2;
      }
      samples++;
    }
    if (samples < (to - from) / 2) {
      lines.push({ opaque: false, mean: [0, 0, 0], std: 0 });
      continue;
    }
    let variance = 0;
    const mean = sum.map((value) => value / samples) as Line["mean"];
    for (let c = 0; c < 3; c++) {
      variance += Math.max(0, squares[c] / samples - mean[c] ** 2);
    }
    lines.push({ opaque: true, mean, std: Math.sqrt(variance / 3) });
  }
  return lines;
}

function colorDistance(a: Line["mean"], b: Line["mean"]): number {
  return Math.max(
    Math.abs(a[0] - b[0]),
    Math.abs(a[1] - b[1]),
    Math.abs(a[2] - b[2]),
  );
}

function medianColor(colors: Line["mean"][]): Line["mean"] {
  const channel = (c: number) => {
    const values = colors.map((color) => color[c]).sort((a, b) => a - b);
    return values[Math.floor(values.length / 2)];
  };
  return [channel(0), channel(1), channel(2)];
}

/** Index du premier côté d'étiquette en partant de `start` dans le sens `step`. */
function labelEdge(lines: Line[], start: number, step: 1 | -1): number | null {
  // Un relief de coque (encoche, flèche moulée) fait quelques lignes
  // texturées ; l'art d'une étiquette en fait bien plus.
  const run = Math.max(2, Math.round(lines.length * 0.06));
  const half = lines.length / 2;
  let index = start;
  while (index >= 0 && index < lines.length && !lines[index].opaque) {
    index += step;
  }
  // Couleur de coque : médiane des lignes extérieures, insensible aux liserés
  // antialiasés et aux arêtes sombres ou brillantes d'un biseau.
  const outer: Line["mean"][] = [];
  const shellSample = Math.max(3, Math.round(lines.length * 0.05));
  for (let k = 0; k < shellSample; k++) {
    const line = lines[index + step * k];
    if (line?.opaque) outer.push(line.mean);
  }
  if (outer.length === 0) return null;
  const shell = { mean: medianColor(outer) };

  // Ligne d'étiquette : texturée, ou unie d'une autre couleur que la coque
  // (aplat de l'art, bandeau blanc, bande du code).
  const isLabel = (line: Line | undefined) =>
    Boolean(
      line?.opaque &&
      (line.std >= LABEL_TEXTURE_STDDEV ||
        colorDistance(line.mean, shell.mean) > SHELL_COLOR_TOLERANCE),
    );
  // L'étiquette commence là où une nette majorité de la fenêtre lui
  // appartient ; un reflet ou une encoche isolés n'y suffisent pas.
  const labelStarts = (at: number) => {
    if (!isLabel(lines[at])) return false;
    let count = 0;
    for (let k = 0; k < run; k++) {
      if (isLabel(lines[at + step * k])) count++;
    }
    return count >= run * 0.8;
  };
  let edge = index;
  while (Math.abs(edge - start) < half && !labelStarts(edge)) edge += step;
  return Math.abs(edge - start) < half ? edge : null;
}

export function detectCartridgeLabelCrop(pixels: Pixels): LabelCrop | null {
  const columns = measureLines(pixels, false);
  const rows = measureLines(pixels, true);
  const left = labelEdge(columns, 0, 1);
  const right = labelEdge(columns, columns.length - 1, -1);
  const top = labelEdge(rows, 0, 1);
  const bottom = labelEdge(rows, rows.length - 1, -1);
  if (left == null || right == null || top == null || bottom == null) {
    return null;
  }
  const crop = {
    left: left / pixels.width,
    top: top / pixels.height,
    width: (right + 1 - left) / pixels.width,
    height: (bottom + 1 - top) / pixels.height,
  };
  // Une « étiquette » minuscule veut dire que la lecture a échoué.
  return crop.width >= 0.5 && crop.height >= 0.5 ? crop : null;
}
