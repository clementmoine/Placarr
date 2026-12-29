/**
 * Planche d'une carte lenticulaire : ses images rangées en grille, leurs marges
 * et leur calage, prêts pour les rendus CSS et WebGL.
 */
import {
  lenticularPanelImgLayout,
  resolveLenticularStripLayoutFromRgba,
  type LenticularGrid,
  type LenticularPanelCrop,
  type StackedStripRowBounds,
} from "../kayouLenticularArt";
import { registerPanels } from "./registration";

export type LenticularSheet = {
  grid: LenticularGrid;
  natural: { w: number; h: number };
  /** Marges de chaque image, calage compris. `null` : planche illisible. */
  crops: LenticularPanelCrop[] | null;
  rowBounds: StackedStripRowBounds | null;
};

/** Boîte d'une carte, pour savoir quelle part de chaque image elle montre. */
const CARD_BOX = { long: 880, short: 630 };

/** Lit les marges d'une planche et cale ses images les unes sur les autres. */
export function measureLenticularSheet(
  pixels: { data: Uint8ClampedArray; width: number; height: number } | null,
  natural: { w: number; h: number },
  grid: LenticularGrid,
  cropProfile?: string | null,
): LenticularSheet {
  if (!pixels) return { grid, natural, crops: null, rowBounds: null };
  const { data, width, height } = pixels;
  const { crops, rowBounds } = resolveLenticularStripLayoutFromRgba(
    data,
    width,
    height,
    grid,
    undefined,
    { cropProfile },
  );
  const [first] = crops;
  if (!first) return { grid, natural, crops, rowBounds };

  const wide =
    width / grid.cols - first.left - first.right >
    height / grid.rows - first.top - first.bottom;
  const boxW = wide ? CARD_BOX.long : CARD_BOX.short;
  const boxH = wide ? CARD_BOX.short : CARD_BOX.long;
  const layouts = crops.map((_, index) =>
    lenticularPanelImgLayout(
      { w: width, h: height },
      grid,
      index,
      boxW,
      boxH,
      crops,
      undefined,
      rowBounds,
    )!,
  );
  const scale = layouts[0]!.width / width;
  const shifts = registerPanels(
    data,
    width,
    height,
    layouts.map(({ left, top }) => ({ x: -left / scale, y: -top / scale })),
    { width: boxW / scale, height: boxH / scale },
  );
  // Chacune fait une part du chemin : aucune ne sort de son bord.
  const middle = (values: number[]) =>
    (Math.min(...values) + Math.max(...values)) / 2;
  const centerX = middle(shifts.map(({ x }) => x));
  const centerY = middle(shifts.map(({ y }) => y));
  return {
    grid,
    natural,
    rowBounds,
    crops: crops.map((crop, index) => ({
      ...crop,
      shiftX: (crop.shiftX ?? 0) - shifts[index]!.x + centerX,
      shiftY: (crop.shiftY ?? 0) - shifts[index]!.y + centerY,
    })),
  };
}

/**
 * Très léger agrandissement : le calage déplace une image d'un ou deux pixels,
 * et le bord blanc du scan ne doit jamais entrer dans la carte.
 */
const COVER_BLEED = 1.025;

export type FaceLayout = {
  width: number;
  height: number;
  left: number;
  top: number;
};

/** Taille et place de la planche pour qu'une image emplisse la carte. */
export function faceLayout(
  sheet: LenticularSheet,
  index: number,
  boxW: number,
  boxH: number,
): FaceLayout | null {
  const layout = lenticularPanelImgLayout(
    sheet.natural,
    sheet.grid,
    index,
    boxW,
    boxH,
    sheet.crops,
    undefined,
    sheet.rowBounds,
  );
  if (!layout) return null;
  return {
    width: layout.width * COVER_BLEED,
    height: layout.height * COVER_BLEED,
    left: boxW / 2 + (layout.left - boxW / 2) * COVER_BLEED,
    top: boxH / 2 + (layout.top - boxH / 2) * COVER_BLEED,
  };
}
