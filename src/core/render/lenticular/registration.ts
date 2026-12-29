/**
 * Calage des images d'une carte lenticulaire entre elles.
 *
 * Le cadre (nom, chiffres, ornements) est imprimé au même endroit sur chaque
 * image : seule l'illustration change. Si la planche scannée les décale d'un
 * pixel, le cadre se dédouble à chaque passage. On cherche donc, pour chaque
 * image, le décalage où ses contours retombent sur ceux de la première.
 */
export type PanelWindow = { x: number; y: number };
export type PanelShift = { x: number; y: number };

const NO_SHIFT: PanelShift = { x: 0, y: 0 };
/** Décalage le plus grand qu'on corrige, pour une image de 134 de large. */
const REACH_FRACTION = 6 / 134;
/** Au-delà, les deux points n'ont rien en commun : l'écart ne compte plus. */
const DIFFERENT = 48;
/** Le bon calage se détache des autres d'au moins cette part. */
const DISTINCT = 0.9;
/** Assez de points de contour pour un calage sûr, sans retarder l'affichage. */
const MAX_EDGES = 4000;

function greyOf(rgba: Uint8ClampedArray): Float32Array {
  const grey = new Float32Array(rgba.length / 4);
  for (let i = 0; i < grey.length; i += 1) {
    grey[i] =
      0.2126 * rgba[i * 4]! +
      0.7152 * rgba[i * 4 + 1]! +
      0.0722 * rgba[i * 4 + 2]!;
  }
  return grey;
}

/** Creux d'une parabole passant par trois mesures voisines, de -0,5 à 0,5. */
function subPixel(before: number, best: number, after: number): number {
  const curve = before - 2 * best + after;
  if (curve <= 0) return 0;
  return Math.max(-0.5, Math.min(0.5, (before - after) / (2 * curve)));
}

/**
 * De combien décaler la fenêtre de chaque image pour que son cadre recouvre
 * celui de la première. `windows` : coin haut gauche de chaque image dans la
 * planche ; `size` : partie commune à toutes. Sans calage net, zéro.
 */
export function registerPanels(
  rgba: Uint8ClampedArray,
  sheetWidth: number,
  sheetHeight: number,
  windows: readonly PanelWindow[],
  size: { width: number; height: number },
): PanelShift[] {
  const origins = windows.map(({ x, y }) => ({
    x: Math.round(x),
    y: Math.round(y),
  }));
  const reference = origins[0];
  const width = Math.floor(size.width);
  const height = Math.floor(size.height);
  const reach = Math.max(2, Math.round(width * REACH_FRACTION));
  if (!reference || width < 24 || height < 24)
    return windows.map(() => NO_SHIFT);

  const grey = greyOf(rgba);
  const at = (x: number, y: number): number =>
    grey[
      Math.min(sheetHeight - 1, Math.max(0, y)) * sheetWidth +
        Math.min(sheetWidth - 1, Math.max(0, x))
    ]!;

  // Seuls les contours situent un calage ; les aplats vont partout.
  const found: { x: number; y: number; value: number; weight: number }[] = [];
  for (let y = reach; y < height - reach; y += 1) {
    for (let x = reach; x < width - reach; x += 1) {
      const px = reference.x + x;
      const py = reference.y + y;
      const weight =
        Math.abs(at(px + 1, py) - at(px - 1, py)) +
        Math.abs(at(px, py + 1) - at(px, py - 1));
      if (weight < 40) continue;
      found.push({ x, y, value: at(px, py), weight });
    }
  }
  if (found.length < 200) return windows.map(() => NO_SHIFT);
  const keepOneIn = Math.ceil(found.length / MAX_EDGES);
  const edges = found.filter((_, i) => i % keepOneIn === 0);
  const total = edges.reduce((sum, edge) => sum + edge.weight, 0);

  return origins.map((origin, index) => {
    if (index === 0) return NO_SHIFT;
    const side = reach * 2 + 1;
    const scores = new Float64Array(side * side);
    let best = 0;
    for (let i = 0; i < scores.length; i += 1) {
      const dx = (i % side) - reach;
      const dy = Math.floor(i / side) - reach;
      let sum = 0;
      for (const edge of edges) {
        const gap = Math.abs(
          at(origin.x + edge.x + dx, origin.y + edge.y + dy) - edge.value,
        );
        sum += edge.weight * (gap < DIFFERENT ? gap : DIFFERENT);
      }
      scores[i] = sum / total;
      if (scores[i]! < scores[best]!) best = i;
    }
    const column = best % side;
    const row = Math.floor(best / side);
    const typical = [...scores].sort((a, b) => a - b)[scores.length >> 1]!;
    const onEdge =
      column === 0 || row === 0 || column === side - 1 || row === side - 1;
    if (onEdge || scores[best]! > typical * DISTINCT) return NO_SHIFT;
    const score = (c: number, r: number) => scores[r * side + c]!;
    // La recherche part de fenêtres arrondies : on rend l'écart des vraies.
    const rounded = (axis: "x" | "y") =>
      origin[axis] -
      windows[index]![axis] -
      (reference[axis] - windows[0]![axis]);
    return {
      x:
        column -
        reach +
        subPixel(
          score(column - 1, row),
          scores[best]!,
          score(column + 1, row),
        ) +
        rounded("x"),
      y:
        row -
        reach +
        subPixel(
          score(column, row - 1),
          scores[best]!,
          score(column, row + 1),
        ) +
        rounded("y"),
    };
  });
}
