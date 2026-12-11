/**
 * Decode retail barcodes from a live video frame.
 *
 * Prefer native BarcodeDetector when present; otherwise the same ZXing
 * ponyfill @yudiel/react-qr-scanner uses (Safari/iOS has no native API —
 * Auto mode used to silently skip barcodes there).
 */

import { frameCanvas } from "./frameCanvas";

const FORMATS = [
  "ean_13",
  "ean_8",
  "upc_a",
  "upc_e",
  "code_128",
  "qr_code",
] as const;

export type BarcodeDetectorSource = "native" | "zxing" | "none";

let lastDetectorSource: BarcodeDetectorSource = "none";

/** Which backend answered the last ensureDetector() (native vs ZXing ponyfill). */
export function getBarcodeDetectorSource(): BarcodeDetectorSource {
  return lastDetectorSource;
}

type DetectorResult = {
  rawValue?: string;
  boundingBox?: { x: number; y: number; width: number; height: number };
};

type DetectorInstance = {
  detect: (source: ImageBitmapSource) => Promise<DetectorResult[]>;
};

export type BarcodeHit = {
  value: string;
  /** Pixel box in the video’s intrinsic coordinate space, when the detector provides one. */
  box?: { x: number; y: number; width: number; height: number };
};

type DetectorCtor = new (opts?: { formats?: string[] }) => DetectorInstance;

let detector: DetectorInstance | null | undefined;
let detectorPromise: Promise<DetectorInstance | null> | null = null;

function globalRoot(): typeof globalThis {
  if (typeof window !== "undefined") return window;
  return globalThis;
}

function nativeCtor(): DetectorCtor | null {
  const Ctor = (globalRoot() as { BarcodeDetector?: DetectorCtor })
    .BarcodeDetector;
  return typeof Ctor === "function" ? Ctor : null;
}

async function loadPonyfillCtor(): Promise<DetectorCtor | null> {
  try {
    const mod = await import("barcode-detector/ponyfill");
    const Ctor = mod.BarcodeDetector as unknown as DetectorCtor;
    return typeof Ctor === "function" ? Ctor : null;
  } catch {
    return null;
  }
}

async function ensureDetector(): Promise<DetectorInstance | null> {
  if (detector !== undefined) return detector;
  if (detectorPromise) return detectorPromise;

  detectorPromise = (async () => {
    const Native = nativeCtor();
    if (Native) {
      try {
        detector = new Native({ formats: [...FORMATS] });
        lastDetectorSource = "native";
        return detector;
      } catch {
        /* fall through to ponyfill */
      }
    }
    const Pony = await loadPonyfillCtor();
    if (!Pony) {
      detector = null;
      lastDetectorSource = "none";
      return null;
    }
    try {
      // Lazy ZXing WASM ponyfill — Safari / desktop without BarcodeDetector.
      detector = new Pony({ formats: [...FORMATS] });
      lastDetectorSource = "zxing";
      return detector;
    } catch {
      detector = null;
      lastDetectorSource = "none";
      return null;
    }
  })();

  return detectorPromise;
}

/**
 * Auto can decode barcodes whenever the ZXing ponyfill (or native API) loads.
 * Always true in the client bundle — do not gate on Chrome-only native API.
 */
export function isBarcodeDetectorSupported(): boolean {
  return true;
}

/** Reset cached detector (tests). */
export function resetBarcodeDetectorForTests(): void {
  detector = undefined;
  detectorPromise = null;
  lastDetectorSource = "none";
}

/**
 * Écart entre deux lectures de code-barres en direct : 8 par seconde avec le
 * détecteur natif (presque gratuit), 5 avec ZXing (iPhone), qui décode en
 * logiciel. Un code visé reste lu en une fraction de seconde.
 */
export function barcodeTickMs(source: BarcodeDetectorSource): number {
  return source === "zxing" ? 200 : 125;
}

/**
 * Grand côté de l'image passée à ZXing (Safari/iOS, pas de détecteur natif).
 * Le ponyfill recopie toute l'image à chaque lecture : en 1080 × 1920, huit
 * fois par seconde, ~45 Mo/s de déchets ; avec la vidéo et les canvas, iOS
 * tuait la page (relevé du 11 décembre). 960 px suffit à un code-barres visé.
 */
export const ZXING_MAX_EDGE = 960;

/** Taille de lecture ZXing pour une image `width × height`, et son échelle. */
export function zxingFrameSize(
  width: number,
  height: number,
  maxEdge = ZXING_MAX_EDGE,
): { width: number; height: number; scale: number } {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return {
    width: Math.round(width * scale),
    height: Math.round(height * scale),
    scale,
  };
}

/**
 * La source à donner au détecteur : la vidéo telle quelle pour le natif
 * (aucune copie), une image réduite dans le canvas réutilisé pour ZXing.
 */
function zxingSource(video: HTMLVideoElement): {
  source: ImageBitmapSource;
  scale: number;
} {
  if (lastDetectorSource !== "zxing") {
    return { source: video, scale: 1 };
  }
  const size = zxingFrameSize(video.videoWidth, video.videoHeight);
  if (size.scale === 1) return { source: video, scale: 1 };
  const frame = frameCanvas("barcode", size.width, size.height);
  if (!frame) return { source: video, scale: 1 };
  frame.ctx.drawImage(video, 0, 0, size.width, size.height);
  return { source: frame.canvas, scale: size.scale };
}

export async function detectBarcodeFromVideo(
  video: HTMLVideoElement,
): Promise<string | null> {
  const hit = await detectBarcodeHitFromVideo(video);
  return hit?.value ?? null;
}

/** Same as detectBarcodeFromVideo, plus optional bounding box for vision overlay. */
export async function detectBarcodeHitFromVideo(
  video: HTMLVideoElement,
): Promise<BarcodeHit | null> {
  if (!video.videoWidth) return null;
  const d = await ensureDetector();
  if (!d) return null;
  try {
    const { source, scale } = zxingSource(video);
    const codes = await d.detect(source);
    const first = codes[0];
    const raw = first?.rawValue?.trim();
    if (!raw) return null;
    const found = first.boundingBox;
    // Cadre lu sur l'image réduite : remis dans le repère de la vidéo.
    const bb =
      found && scale !== 1
        ? {
            x: found.x / scale,
            y: found.y / scale,
            width: found.width / scale,
            height: found.height / scale,
          }
        : found;
    const box =
      bb &&
      Number.isFinite(bb.x) &&
      Number.isFinite(bb.y) &&
      Number.isFinite(bb.width) &&
      Number.isFinite(bb.height) &&
      bb.width > 0 &&
      bb.height > 0
        ? { x: bb.x, y: bb.y, width: bb.width, height: bb.height }
        : undefined;
    return { value: raw, box };
  } catch {
    return null;
  }
}

/**
 * Code-barres d'une photo (mode photo, sans caméra en direct) : même
 * détecteur que la vidéo, sur l'image décodée. `null` si l'image ne se
 * décode pas ou ne porte pas de code lisible.
 */
export async function detectBarcodeFromImage(
  image: Blob,
): Promise<string | null> {
  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(image);
    const d = await ensureDetector();
    if (!d) return null;
    const codes = await d.detect(bitmap);
    return codes[0]?.rawValue?.trim() || null;
  } catch {
    return null;
  } finally {
    bitmap?.close();
  }
}
