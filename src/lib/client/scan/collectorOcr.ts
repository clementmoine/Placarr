/**
 * Collector-band geometry + filters shared by client helpers and server PP-OCR.
 *
 * Live identify runs client PP-OCR first (`paddleCollectorOcr.client`,
 * ppu-paddle-ocr/web on ort-web); server `paddleCollectorOcr` (same lib on
 * onnxruntime-node) is the automatic HTTP fallback. Tesseract is an optional
 * offline helper — not on the scan critical path.
 */

export type CollectorBandRect = {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
};

/** Word box in the *source image* pixel space (after band offset applied). */
export type OcrWordBox = {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  confidence: number;
};

export type CollectorOcrResult = {
  text: string;
  words: OcrWordBox[];
  /** Band crop used, in source image pixels. */
  band: CollectorBandRect;
  sourceWidth: number;
  sourceHeight: number;
  engine: "tesseract" | "ppocr-client";
};

/**
 * Bottom strip where collector / set codes live (e.g. `184/204 • FR • 2`).
 * Keep this tight — 22% used to swallow Lorcana flavor text and poison OCR.
 */
export const OCR_BAND_HEIGHT_FRAC = 0.12;
/**
 * Top strip where the printed name lives on most TCG faces (and on unique
 * versos). Read as a *clue* — never as a sure identity by itself. Kept
 * separate from the footer so flavor text cannot invent a collector number.
 */
export const OCR_TITLE_BAND_HEIGHT_FRAC = 0.18;
/**
 * Side inset for a loose crop (the live AABB), where the card's own edge and
 * whatever lies beside it sit in the strip. A rectified band is cut on the
 * card's own corners and needs none: the collector number starts flush with
 * the left edge, and 4 % of the width eats its first digits.
 */
export const OCR_BAND_INSET_X_FRAC = 0.04;

export function collectorBandRect(
  width: number,
  height: number,
  insetXFrac: number = OCR_BAND_INSET_X_FRAC,
): CollectorBandRect {
  const w = Math.max(1, Math.floor(width));
  const h = Math.max(1, Math.floor(height));
  const insetX = Math.floor(w * Math.max(0, insetXFrac));
  const sh = Math.max(8, Math.floor(h * OCR_BAND_HEIGHT_FRAC));
  const sy = Math.max(0, h - sh);
  const sw = Math.max(1, w - insetX * 2);
  return { sx: insetX, sy, sw, sh };
}

/** Top nameplate band — same inset rules as {@link collectorBandRect}. */
export function titleBandRect(
  width: number,
  height: number,
  insetXFrac: number = OCR_BAND_INSET_X_FRAC,
): CollectorBandRect {
  const w = Math.max(1, Math.floor(width));
  const h = Math.max(1, Math.floor(height));
  const insetX = Math.floor(w * Math.max(0, insetXFrac));
  const sh = Math.max(8, Math.floor(h * OCR_TITLE_BAND_HEIGHT_FRAC));
  const sw = Math.max(1, w - insetX * 2);
  return { sx: insetX, sy: 0, sw, sh };
}

/**
 * Collector band of a card detected inside a larger frame (live AABB), in
 * frame pixels. Same geometry as {@link collectorBandRect}, offset by the
 * card's position and clamped to the frame. Lets OCR read the footer at
 * native camera resolution instead of a 640 px identify thumbnail.
 */
export function collectorBandRectInRegion(
  region: { left: number; top: number; width: number; height: number },
  frame: { width: number; height: number },
): CollectorBandRect | null {
  if (region.width < 32 || region.height < 32) return null;
  const local = collectorBandRect(region.width, region.height);
  const sx = Math.max(0, Math.floor(region.left + local.sx));
  const sy = Math.max(0, Math.floor(region.top + local.sy));
  const ex = Math.min(
    frame.width,
    Math.ceil(region.left + local.sx + local.sw),
  );
  const ey = Math.min(
    frame.height,
    Math.ceil(region.top + local.sy + local.sh),
  );
  const sw = ex - sx;
  const sh = ey - sy;
  if (sw < 16 || sh < 6) return null;
  return { sx, sy, sw, sh };
}

/** Smallest band width PP-OCR reads footers reliably at (glyphs ≥ ~25 px). */
export const OCR_BAND_TARGET_WIDTH = 1600;
export const OCR_BAND_MAX_UPSCALE = 4;

/** Upscale factor for a band crop: hit the target width, never blow up >4×. */
export function collectorBandUpscale(bandWidth: number): number {
  if (bandWidth <= 0) return 1;
  return Math.min(
    OCR_BAND_MAX_UPSCALE,
    Math.max(1, OCR_BAND_TARGET_WIDTH / bandWidth),
  );
}

/**
 * Collector-shaped token? Slash ids (`8/204`), set codes (`TB2-045`), or
 * `#12` — not bare digit noise like `4-12-7` (foil / OCR hallucinations).
 */
export function looksLikeCollectorToken(text: string): boolean {
  const raw = text.replace(/\s+/g, " ").trim();
  if (raw.length < 2) return false;
  // Reject hyphenated digit-only noise (common PP-OCR foil hallucination).
  if (/^\d+(?:[-\s.]\d+){1,4}$/.test(raw)) return false;
  if (/\d{1,4}\s*\/\s*\d{1,4}/.test(raw)) return true;
  if (/\b[A-Z]{1,4}\d{0,2}\s*-\s*\d{1,4}\b/i.test(raw)) return true;
  if (/\b(?:no\.?|n°|#)\s*\d{1,4}\b/i.test(raw)) return true;
  return false;
}

/** Keep collector-ish tokens; drop OCR noise ("hh", `4-12-7`, huge boxes). */
export function isPlausibleCollectorWord(
  text: string,
  box: { width: number; height: number },
  band: { sw: number; sh: number },
  confidence: number,
): boolean {
  const raw = text.replace(/\s+/g, " ").trim();
  if (!looksLikeCollectorToken(raw)) return false;
  const conf01 = confidence <= 1 ? confidence : confidence / 100;
  if (conf01 < 0.45) return false;
  if (box.width <= 0 || box.height <= 0) return false;
  if (box.width > band.sw * 0.85 || box.height > band.sh * 0.55) return false;
  if (box.width * box.height > band.sw * band.sh * 0.35) return false;
  return true;
}
