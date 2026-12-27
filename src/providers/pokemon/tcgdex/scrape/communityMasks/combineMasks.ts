/**
 * Réunit les masques de deux dépôts dans un même cadre : 255 sur le foil, 0
 * ailleurs. Calcul pur, sans fichier.
 */
import {
  MASK_FRAME,
  type Ellipse,
  type FrameDepth,
  type PixelBox,
} from "@/providers/shared/cardFoilMask/foilMask";

export type SheetIndex = Record<
  string,
  {
    window: PixelBox;
    columns: number;
    cards: string[];
    other_windows: Record<string, PixelBox>;
  }
>;

/** Pixels de planche par pixel de carte. */
const SHEET_SCALE = 0.5;
/** Écart toléré avant de choisir un dépôt plutôt que de croiser les deux. */
export const MIN_AGREEMENT = 0.9;
const LIT = 128;

/** Arrondi au pair, comme le Python qui a dessiné les planches. */
function roundHalfEven(value: number): number {
  const floor = Math.floor(value);
  const rest = value - floor;
  return rest > 0.5 || (rest === 0.5 && floor % 2 === 1) ? floor + 1 : floor;
}

/** Case d'une carte sur sa planche, et la fenêtre qu'elle remplit. */
export function sheetCell(
  index: SheetIndex,
  cardId: string,
): {
  cell: { left: number; top: number; width: number; height: number };
  window: PixelBox;
} | null {
  const sheet = index[cardId.slice(0, cardId.lastIndexOf("-"))];
  const at = sheet?.cards.indexOf(cardId) ?? -1;
  if (!sheet || at < 0) return null;
  const [left, top, right, bottom] = sheet.window;
  const width = roundHalfEven((right - left) * SHEET_SCALE);
  const height = roundHalfEven((bottom - top) * SHEET_SCALE);
  return {
    cell: {
      left: (at % sheet.columns) * width,
      top: Math.floor(at / sheet.columns) * height,
      width,
      height,
    },
    window: sheet.other_windows[cardId] ?? sheet.window,
  };
}

/** Part de la fenêtre où les deux masques disent la même chose. */
export function maskAgreement(
  a: ArrayLike<number>,
  b: ArrayLike<number>,
  [left, top, right, bottom]: PixelBox,
): number {
  let same = 0;
  for (let y = top; y < bottom; y += 1) {
    for (let x = left; x < right; x += 1) {
      const i = y * MASK_FRAME.width + x;
      if (a[i]! >= LIT === b[i]! >= LIT) same += 1;
    }
  }
  return same / ((right - left) * (bottom - top));
}

/** Rien ne brille hors de la fenêtre, ni sous la pastille d'évolution. */
export function clipToWindow(
  mask: ArrayLike<number>,
  [left, top, right, bottom]: PixelBox,
  badge: Ellipse | null = null,
): Uint8Array {
  const out = new Uint8Array(MASK_FRAME.width * MASK_FRAME.height);
  for (let y = top; y < bottom; y += 1) {
    for (let x = left; x < right; x += 1) {
      if (
        badge &&
        ((x - badge[0]) / badge[2]) ** 2 + ((y - badge[1]) / badge[3]) ** 2 < 1
      ) {
        continue;
      }
      const i = y * MASK_FRAME.width + x;
      out[i] = mask[i]!;
    }
  }
  return out;
}

/** Ajoute au masque le bord de la carte, donné à l'échelle du cadre commun. */
export function withFrame(
  mask: Uint8Array,
  depth: FrameDepth,
  { width, height }: { width: number; height: number } = MASK_FRAME,
): Uint8Array {
  const [left, top, right, bottom] = depth.map((value, side) =>
    Math.round(
      side % 2 === 0
        ? (value * width) / MASK_FRAME.width
        : (value * height) / MASK_FRAME.height,
    ),
  ) as [number, number, number, number];
  return mask.map((value, i) => {
    const x = i % width;
    const y = Math.floor(i / width);
    const inside =
      x >= left && x < width - right && y >= top && y < height - bottom;
    return inside ? value : 255;
  });
}

/**
 * Deux masques d'accord se croisent : le foil ne passe sur aucun des deux
 * Pokémon. S'ils divergent, l'un d'eux s'est trompé et le croisement garderait
 * son erreur : un seul est pris.
 */
export function combineMasks(
  cutout: ArrayLike<number>,
  sheet: ArrayLike<number>,
  window: PixelBox,
  preferCutout: boolean,
): { mask: Uint8Array; agreement: number; used: ("cutouts" | "sheets")[] } {
  const agreement = maskAgreement(cutout, sheet, window);
  if (preferCutout) {
    return {
      mask: clipToWindow(cutout, window),
      agreement,
      used: ["cutouts"],
    };
  }
  const mask = clipToWindow(sheet, window);
  if (agreement < MIN_AGREEMENT) return { mask, agreement, used: ["sheets"] };
  return {
    mask: mask.map((value, i) => Math.min(value, cutout[i]!)),
    agreement,
    used: ["cutouts", "sheets"],
  };
}
