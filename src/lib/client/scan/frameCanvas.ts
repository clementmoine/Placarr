/**
 * Canvas des boucles d'image du scan (contours, coins, netteté, code-barres) :
 * un par usage, réutilisé d'une image à l'autre. Un canvas neuf à chaque image
 * n'est rendu qu'au passage du ramasse-miettes ; plusieurs fois par seconde,
 * ils s'accumulaient et iOS tuait la page (relevé iPhone du 11 décembre).
 */
export type FrameCanvasUse = "quad" | "quad-onnx" | "roi" | "barcode";

type FrameCanvas = {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
};

const canvases = new Map<FrameCanvasUse, FrameCanvas>();

/** Le canvas de cet usage, à la taille demandée ; `null` hors navigateur. */
export function frameCanvas(
  use: FrameCanvasUse,
  width: number,
  height: number,
): FrameCanvas | null {
  let entry = canvases.get(use);
  if (!entry) {
    if (typeof document === "undefined") return null;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    entry = { canvas, ctx };
    canvases.set(use, entry);
  }
  // Changer la taille vide le canvas : seulement quand elle change.
  if (entry.canvas.width !== width) entry.canvas.width = width;
  if (entry.canvas.height !== height) entry.canvas.height = height;
  return entry;
}

export function resetFrameCanvasesForTests(): void {
  canvases.clear();
}

/**
 * Vide un canvas jetable dès qu'on en a tiré l'image : Safari iOS plafonne la
 * mémoire de tous les canvas et ne rend la leur qu'au ramasse-miettes ; un
 * canvas remis à 0 × 0 la rend aussitôt (contournement des rapports WebKit).
 */
export function releaseCanvas(canvas: HTMLCanvasElement | null): void {
  if (!canvas) return;
  canvas.width = 0;
  canvas.height = 0;
}
