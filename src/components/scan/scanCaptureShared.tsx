"use client";

/**
 * Unified live scanner — one MediaStream, always Auto (barcode + card).
 * Lens-minimal chrome: pinch/wheel zoom, no mode switch. Never auto-adds.
 */

import { frameCanvas, releaseCanvas } from "@/lib/client/scan/frameCanvas";
import { prefillFromHydrated } from "@/lib/client/scan/hydrateScanLock";
import { type CollectorBandGrab } from "@/lib/client/scan/grabCollectorBand";
import {
  getScanDebugSnapshot,
  patchScanDebug,
} from "@/lib/client/scan/scanDebugStore";
import {
  mapVideoRectToObjectCover,
  type ScanVisionRect,
  type ScanVisionText,
} from "@/lib/client/scan/scanVisionOverlay";
import { createLog } from "@/lib/log";
import { identifyCropRect, type VideoRegion } from "./scanCaptureMath";

// Lignes de progression : sortie telle quelle (journal du job compris).
export const rawLog = createLog();

/** @deprecated Always Auto — kept for call-site typing during migration. */
export type ScanMode = "auto" | "barcode" | "card";

/**
 * One identify sample: 640 px face thumbnail + native-res collector band,
 * plus the same band taken from the other end of the card (which end carries
 * the collector line is settled by reading them, not assumed).
 *
 * `frame` is the same camera moment at full-ish resolution — server fallback
 * dewarps it. Posting only the face crop made landscape foil cards (Ninja
 * Sensei) miss: AABB/face embeds sat ~500 while full-frame dewarp hits ~250.
 */
export type IdentifySample = {
  face: Blob;
  band: CollectorBandGrab | null;
  bandHalfTurn: CollectorBandGrab | null;
  frame: Blob | null;
};

export type CardLiveMatch = {
  printKey: string;
  lang: string;
  distance: number;
  faceUrl?: string | null;
  packId?: string;
  artRel?: string;
  ambiguous?: boolean;
  method?: "embed" | "dhash";
  confidence?: "sure" | "doubt" | "miss";
};

/** Sealed packshot hit — shown in the same doubt carousel as cards. */
export type ProductLiveMatch = {
  productKey: string;
  lang: string;
  slug?: string;
  distance: number;
  faceUrl?: string | null;
  packId?: string;
  ambiguous?: boolean;
  method?: "embed";
  confidence?: "sure" | "doubt" | "miss";
};

/** Pause after a stable session lock before hunting the next card. */
export const SAMPLE_STABLE_MS = 1800;
export const ROI_SIZE = 96;

export function publishOcrVision(
  video: HTMLVideoElement,
  words: Array<{
    text: string;
    x: number;
    y: number;
    width: number;
    height: number;
  }>,
  preview: string,
  keepBarcode?: ScanVisionRect | null,
  /** Card crop AABB in video pixels — server OCR coords are crop-relative. */
  cropAabb?: VideoRegion | null,
  cropSize?: { width: number; height: number } | null,
): void {
  const overlays: ScanVisionRect[] = [];
  if (keepBarcode) overlays.push(keepBarcode);
  const texts: ScanVisionText[] = [];
  const srcW = cropSize?.width ?? 0;
  const srcH = cropSize?.height ?? 0;
  // Native-band OCR reports words in *frame* pixels (source == video):
  // identity mapping, not crop-relative.
  const frameSpace =
    srcW === video.videoWidth && srcH === video.videoHeight && srcW > 0;
  const aabb = frameSpace
    ? { left: 0, top: 0, width: srcW, height: srcH }
    : cropAabb;
  if (aabb && srcW > 0 && srcH > 0) {
    words.forEach((w, i) => {
      const vx = aabb.left + (w.x / srcW) * aabb.width;
      const vy = aabb.top + (w.y / srcH) * aabb.height;
      const vw = (w.width / srcW) * aabb.width;
      const vh = (w.height / srcH) * aabb.height;
      if (vw <= 0 || vh <= 0) return;
      if (vw > aabb.width * 0.9 || vh > aabb.height * 0.2) return;
      const mapped = mapVideoRectToObjectCover(video, {
        x: vx,
        y: vy,
        width: vw,
        height: vh,
      });
      if (!mapped) return;
      if (mapped.w > 0.45 || mapped.h > 0.12) return;
      texts.push({
        id: `ocr-${i}-${w.text}`,
        text: w.text,
        ...mapped,
      });
    });
  }
  patchScanDebug({
    overlays,
    texts,
    ocrPreview: preview.slice(0, 48),
  });
}

export function clearCardVisionOverlays(
  keepBarcode?: ScanVisionRect | null,
): void {
  patchScanDebug({
    texts: [],
    ocrPreview: "",
    overlays: keepBarcode ? [keepBarcode] : [],
    quadSource: keepBarcode ? "none" : getScanDebugSnapshot().quadSource,
  });
}

/**
 * Grab a JPEG for identify. Crop to live AABB only when it is card-shaped;
 * a bad classical blob (common on purple/dark arts) poisons the embed — prefer
 * full-frame + server dewarp/card_live in that case.
 */
export async function grabFinderBlob(
  video: HTMLVideoElement,
  region?: VideoRegion | null,
): Promise<Blob | null> {
  const width = video.videoWidth;
  const height = video.videoHeight;
  if (!width || !height) return null;

  const { sx, sy, sw, sh } = identifyCropRect(region, width, height);

  const maxEdge = 640;
  const scale = Math.min(1, maxEdge / Math.max(sw, sh));
  const dw = Math.max(1, Math.round(sw * scale));
  const dh = Math.max(1, Math.round(sh * scale));
  const canvas = document.createElement("canvas");
  canvas.width = dw;
  canvas.height = dh;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, dw, dh);
  return new Promise((resolve) =>
    canvas.toBlob(
      (blob) => {
        releaseCanvas(canvas);
        resolve(blob);
      },
      "image/jpeg",
      0.88,
    ),
  );
}

/** Full camera frame for server dewarp (long edge capped — upload budget). */
export async function grabVideoFrameBlob(
  video: HTMLVideoElement,
  maxEdge = 1280,
): Promise<Blob | null> {
  const width = video.videoWidth;
  const height = video.videoHeight;
  if (!width || !height) return null;
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  const dw = Math.max(1, Math.round(width * scale));
  const dh = Math.max(1, Math.round(height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = dw;
  canvas.height = dh;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, width, height, 0, 0, dw, dh);
  return new Promise((resolve) =>
    canvas.toBlob(
      (blob) => {
        releaseCanvas(canvas);
        resolve(blob);
      },
      "image/jpeg",
      0.88,
    ),
  );
}

/**
 * Card ROI for quality gates. Prefer the live-detected AABB so gates match
 * what we crop for identify — the fixed center guide was gating on empty
 * table while the green "card" overlay already locked the real object.
 */
export function sampleCardRoi(
  video: HTMLVideoElement,
  region?: VideoRegion | null,
): {
  data: Uint8ClampedArray;
  width: number;
  height: number;
  sourceEdgePx: number;
} | null {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return null;

  let left: number;
  let top: number;
  let guideW: number;
  let guideH: number;
  if (region && region.width >= 48 && region.height >= 48) {
    left = region.left;
    top = region.top;
    guideW = region.width;
    guideH = region.height;
  } else {
    guideW = vw * 0.78;
    guideH = guideW / (63 / 88);
    left = (vw - guideW) / 2;
    top = (vh - guideH) / 2;
  }

  const frame = frameCanvas("roi", ROI_SIZE, ROI_SIZE);
  if (!frame) return null;
  const { ctx } = frame;
  ctx.drawImage(video, left, top, guideW, guideH, 0, 0, ROI_SIZE, ROI_SIZE);
  const image = ctx.getImageData(0, 0, ROI_SIZE, ROI_SIZE);
  return {
    data: image.data,
    width: ROI_SIZE,
    height: ROI_SIZE,
    sourceEdgePx: Math.max(guideW, guideH),
  };
}

export type ScanAddPrefill = ReturnType<typeof prefillFromHydrated>;
