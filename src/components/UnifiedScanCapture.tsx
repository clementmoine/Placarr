"use client";

/**
 * Unified live scanner — one MediaStream, always Auto (barcode + card).
 * Lens-minimal chrome: pinch/wheel zoom, no mode switch. Never auto-adds.
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  Bug,
  Flashlight,
  FlashlightOff,
  ImageIcon,
  Plus,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useQuery } from "@tanstack/react-query";

import { ScanOverlay, type ScanPhase } from "@/components/scan/ScanOverlay";
import { ScanSessionMiniCard } from "@/components/scan/ScanSessionMiniCard";
import {
  ManualUnrecognizedSheet,
  type ManualUnrecognizedPayload,
} from "@/components/scan/ManualUnrecognizedSheet";
import { useLocale } from "@/lib/client/providers/LocaleProvider";
import {
  markCameraUnavailable,
  useCameraAvailability,
} from "@/lib/client/hooks/useCameraAvailability";
import { getShelves } from "@/lib/api/shelves";
import { saveItem } from "@/lib/api/items";
import {
  hydrateScanLock,
  prefillFromHydrated,
  type HydratedScanLock,
} from "@/lib/client/scan/hydrateScanLock";
import { itemPath } from "@/lib/routing/slugs";
import { AdaptivePerf } from "@/lib/client/scan/adaptivePerf";
import {
  detectBarcodeHitFromVideo,
  getBarcodeDetectorSource,
  isBarcodeDetectorSupported,
} from "@/lib/client/scan/barcodeFromVideo";
import {
  applyContinuousFocus,
  applyTorch,
  applyZoom,
  getVideoTrack,
  summarizeCameraCapabilities,
  type CameraCapabilitiesSummary,
} from "@/lib/client/scan/cameraControls";
import {
  identifyCardBlobClient,
  recognizeCollectorBandClient,
} from "@/lib/client/scan/clientIdentify";
import {
  grabCollectorBandBlob,
  type CollectorBandGrab,
} from "@/lib/client/scan/grabCollectorBand";
import { hapticLong, hapticShort } from "@/lib/client/scan/haptics";
import { grabRectifiedSample } from "@/lib/client/scan/rectifyCardFace";
import {
  bootScanRuntime,
  getScanRuntime,
  isScanRuntimeReady,
} from "@/lib/client/scan/scanRuntime";
import { releaseInfer, tryAcquireInfer } from "@/lib/client/scan/scanBudget";
import { pickSubjectAtNorm } from "@/lib/client/scan/subjectFocus";
import {
  useScanPipeline,
  type LiveSubjectHit,
} from "@/lib/client/scan/useScanPipeline";
import { startVideoFrameLoop } from "@/lib/client/scan/videoFrameLoop";
import {
  nextZoomFromPinch,
  nextZoomFromWheel,
  resolveZoomRange,
  touchDistance,
} from "@/lib/client/scan/pinchZoom";
import {
  evaluateQualityGates,
  looksLikeCardBack,
  type QualityHint,
} from "@/lib/client/scan/qualityGates";
import {
  alignedFrameWeight,
  createAcceptState,
  observeWinner,
  pickAlignedWinner,
  type AcceptState,
} from "@/lib/client/scan/scanAccept";
import {
  getScanDebugSnapshot,
  isScanDebugEnabled,
  patchScanDebug,
  resetScanDebug,
  setScanDebugEnabled,
  subscribeScanDebug,
} from "@/lib/client/scan/scanDebugStore";
import { scanOverlayHint } from "@/lib/client/scan/scanHints";
import { ScanSession, type SessionLock } from "@/lib/client/scan/scanSession";
import {
  mapVideoRectToObjectCover,
  type ScanVisionRect,
  type ScanVisionText,
} from "@/lib/client/scan/scanVisionOverlay";
import { SharpestBurst } from "@/lib/client/scan/sharpestBurst";
import { cn } from "@/lib/shared/utils";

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
type IdentifySample = {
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

const CAMERA_CONSTRAINTS: MediaStreamConstraints = {
  audio: false,
  video: {
    facingMode: { ideal: "environment" },
    // 1080p: the collector footer is ~8 px tall at 720p on a phone held at
    // arm's length — unreadable by any OCR. Sobel/DocAligner downsample
    // anyway; only the OCR band grab reads these pixels at native size.
    width: { ideal: 1920 },
    height: { ideal: 1080 },
  },
};

/** Pause after a stable session lock before hunting the next card. */
const SAMPLE_STABLE_MS = 1800;
/** Barcode gets its own high-frequency loop — priority over card/OCR. */
const BARCODE_TICK_MS = 125; // ~8 Hz
const ROI_SIZE = 96;

/** Live DINOv2 hits land ~120–380 milli-dissimilarity (not cosine). */
const EMBED_SCORE_CEILING = 500;

function distanceToScore(distance: number, method?: string): number {
  if (method === "embed") {
    return Math.max(0, Math.min(1, 1 - distance / EMBED_SCORE_CEILING));
  }
  // dHash hammings often 0..40
  return Math.max(0, Math.min(1, 1 - distance / 28));
}

function artKeyOf(printKey: string): string {
  const slash = printKey.indexOf("/");
  if (slash > 0) return printKey.slice(0, slash);
  const hash = printKey.indexOf("#");
  if (hash > 0) return printKey.slice(0, hash);
  return printKey;
}

function publishOcrVision(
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

function clearCardVisionOverlays(keepBarcode?: ScanVisionRect | null): void {
  patchScanDebug({
    texts: [],
    ocrPreview: "",
    overlays: keepBarcode ? [keepBarcode] : [],
    quadSource: keepBarcode ? "none" : getScanDebugSnapshot().quadSource,
  });
}

type VideoRegion = {
  left: number;
  top: number;
  width: number;
  height: number;
};

/** Only crop to a live AABB when it looks like a stable card window. */
function aabbSafeForIdentifyCrop(
  region: VideoRegion,
  videoW: number,
  videoH: number,
): boolean {
  if (region.width < 64 || region.height < 64) return false;
  const ar = region.width / region.height;
  // Portrait card ~0.72; reject wildly skewed classical blobs.
  if (ar < 0.55 || ar > 0.9) return false;
  const frac = (region.width * region.height) / (videoW * videoH);
  // Match live overlay gate (~0.78 coverage) so a painted quad can be cropped.
  if (frac < 0.08 || frac > 0.78) return false;
  return true;
}

/**
 * Grab a JPEG for identify. Crop to live AABB only when it is card-shaped;
 * a bad classical blob (common on purple/dark arts) poisons the embed — prefer
 * full-frame + server dewarp/card_live in that case.
 */
async function grabFinderBlob(
  video: HTMLVideoElement,
  region?: VideoRegion | null,
): Promise<Blob | null> {
  const width = video.videoWidth;
  const height = video.videoHeight;
  if (!width || !height) return null;

  let sx = 0;
  let sy = 0;
  let sw = width;
  let sh = height;
  if (region && aabbSafeForIdentifyCrop(region, width, height)) {
    const padX = region.width * 0.06;
    const padY = region.height * 0.06;
    sx = Math.max(0, Math.floor(region.left - padX));
    sy = Math.max(0, Math.floor(region.top - padY));
    const ex = Math.min(width, Math.ceil(region.left + region.width + padX));
    const ey = Math.min(height, Math.ceil(region.top + region.height + padY));
    sw = Math.max(48, ex - sx);
    sh = Math.max(48, ey - sy);
  }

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
    canvas.toBlob((blob) => resolve(blob), "image/jpeg", 0.88),
  );
}

/** Full camera frame for server dewarp (long edge capped — upload budget). */
async function grabVideoFrameBlob(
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
    canvas.toBlob((blob) => resolve(blob), "image/jpeg", 0.88),
  );
}

/**
 * Card ROI for quality gates. Prefer the live-detected AABB so gates match
 * what we crop for identify — the fixed center guide was gating on empty
 * table while the green "card" overlay already locked the real object.
 */
function sampleCardRoi(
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

  const canvas = document.createElement("canvas");
  canvas.width = ROI_SIZE;
  canvas.height = ROI_SIZE;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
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

export function UnifiedScanCapture({
  active = true,
  preferredShelfId,
  pathname,
  onCommitAdd,
  onOpenOwned,
  onClose,
  cameraClassName,
}: {
  active?: boolean;
  preferredShelfId?: string | null;
  pathname?: string | null;
  /** Open the single ItemModal with hydrate prefill (non-owned add). */
  onCommitAdd: (prefill: ScanAddPrefill) => void;
  /** Navigate to an already-owned item. */
  onOpenOwned: (path: string) => void;
  /** Close the scanner shell (same chrome as torch / gallery). */
  onClose?: () => void;
  cameraClassName?: string;
}) {
  const { t, locale } = useLocale();
  const { isCameraUnavailable, isCheckingCamera } = useCameraAvailability();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cameraShellRef = useRef<HTMLDivElement | null>(null);
  const inFlightRef = useRef(false);
  const genRef = useRef(0);
  const acceptRef = useRef<AcceptState>(createAcceptState());
  const frameRef = useRef(0);
  const aimStartedRef = useRef<number | null>(null);
  const sessionRef = useRef(new ScanSession());
  const adaptiveRef = useRef(new AdaptivePerf());
  const burstRef = useRef(new SharpestBurst<IdentifySample>({ windowMs: 300 }));
  const backoffUntilRef = useRef(0);
  const fpsTimesRef = useRef<number[]>([]);
  const zoomRef = useRef(1);
  const pinchRef = useRef<{ startDist: number; startZoom: number } | null>(
    null,
  );
  const longPressRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const barcodeOverlayRef = useRef<ScanVisionRect | null>(null);
  const barcodeSeenAtRef = useRef(0);
  const lastCardAabbRef = useRef<VideoRegion | null>(null);
  /** Raw video-pixel corners of the live card — identify rectifies these. */
  const lastCardCornersRef = useRef<LiveSubjectHit["cornersVideo"]>(null);
  const onnxGenRef = useRef(0);

  const {
    tickSubject,
    promoteFocus,
    clearFocus,
    noteIdentify,
    noteOcr,
    noteBarcode,
    allowIdentifyTick,
  } = useScanPipeline();
  const subjectsRef = useRef<LiveSubjectHit[]>([]);

  const [live, setLive] = useState(false);
  const [starting, setStarting] = useState(false);
  /** On-device engines (ORT / OCR / DINOv2) — not the camera permission. */
  const [enginesReady, setEnginesReady] = useState(() => isScanRuntimeReady());
  const enginesReadyRef = useRef(enginesReady);
  const [sampling, setSampling] = useState(false);
  const [phase, setPhase] = useState<ScanPhase>("looking");
  const [gateHint, setGateHint] = useState<QualityHint>("ok");
  const [identifyMiss, setIdentifyMiss] = useState(false);
  const [matches, setMatches] = useState<CardLiveMatch[]>([]);
  const [productMatches, setProductMatches] = useState<ProductLiveMatch[]>([]);
  const [stable, setStable] = useState<CardLiveMatch | null>(null);
  const [stableProduct, setStableProduct] = useState<ProductLiveMatch | null>(
    null,
  );
  const [sessionLocks, setSessionLocks] = useState<SessionLock[]>([]);
  const [hydrations, setHydrations] = useState<
    Record<string, HydratedScanLock>
  >({});
  const hydrateAbortRef = useRef(new Map<string, AbortController>());
  const [manualOpen, setManualOpen] = useState(false);
  const [reviewIndex, setReviewIndex] = useState(0);
  const [torchOn, setTorchOn] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [caps, setCaps] = useState<CameraCapabilitiesSummary>({
    torch: false,
    zoom: false,
    zoomMin: 1,
    zoomMax: 1,
    zoomStep: 0.1,
    focusMode: false,
  });
  const [barcodePaused, setBarcodePaused] = useState(false);
  /** Lens layout: camera-first vs results sheet (scan keeps running either way). */
  const [panel, setPanel] = useState<"camera" | "results" | "review">("camera");

  const { data: shelves } = useQuery({
    queryKey: ["shelves", "picker"],
    queryFn: () => getShelves(null, { lite: true }),
    enabled: active,
  });
  const [quadNorm, setQuadNorm] = useState<Array<{
    x: number;
    y: number;
  }> | null>(null);
  const [secondaryQuadsNorm, setSecondaryQuadsNorm] = useState<
    Array<Array<{ x: number; y: number }>>
  >([]);

  useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);

  const debugEnabled = useSyncExternalStore(
    subscribeScanDebug,
    isScanDebugEnabled,
    () => false,
  );

  /** Stops the camera tracks (refs only — safe inside an effect body). */
  const releaseStream = useCallback(() => {
    const stream = streamRef.current;
    streamRef.current = null;
    if (stream) {
      for (const track of stream.getTracks()) track.stop();
    }
    const video = videoRef.current;
    if (video) video.srcObject = null;
  }, []);

  const stopStream = useCallback(() => {
    releaseStream();
    setLive(false);
    setTorchOn(false);
  }, [releaseStream]);

  // Camera switched on / off: update the UI state during render (no effect
  // pass); the effect below only drives the stream itself.
  const cameraOn = active && !isCameraUnavailable && !isCheckingCamera;
  const [cameraWasOn, setCameraWasOn] = useState(false);
  if (cameraOn !== cameraWasOn) {
    setCameraWasOn(cameraOn);
    if (cameraOn) {
      setStarting(true);
    } else {
      setLive(false);
      setTorchOn(false);
    }
  }

  useEffect(() => {
    if (!cameraOn) {
      releaseStream();
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const stream =
          await navigator.mediaDevices.getUserMedia(CAMERA_CONSTRAINTS);
        if (cancelled) {
          for (const track of stream.getTracks()) track.stop();
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => {});
        }
        const track = getVideoTrack(stream);
        setCaps(summarizeCameraCapabilities(track));
        if (track) {
          void applyContinuousFocus(track);
        }
        setLive(true);
      } catch (error) {
        if (!cancelled) {
          markCameraUnavailable();
          toast.error(t("scanner.error"));
          console.warn("[UnifiedScanCapture] camera", error);
        }
      } finally {
        if (!cancelled) setStarting(false);
      }
    })();
    return () => {
      cancelled = true;
      stopStream();
    };
  }, [cameraOn, releaseStream, stopStream, t]);

  // Scanner closed: clear the session UI during render (no effect pass); the
  // effect below resets the non-React state (refs, debug store, aborts).
  const [wasActive, setWasActive] = useState(active);
  if (active !== wasActive) {
    setWasActive(active);
    if (!active) {
      setSessionLocks([]);
      setHydrations({});
      setMatches([]);
      setProductMatches([]);
      setStable(null);
      setStableProduct(null);
      setPhase("looking");
      setBarcodePaused(false);
      setManualOpen(false);
      setPanel("camera");
      setReviewIndex(0);
    }
  }

  useEffect(() => {
    if (!active) {
      resetScanDebug();
      acceptRef.current = createAcceptState();
      adaptiveRef.current.reset();
      sessionRef.current.clear();
      for (const controller of hydrateAbortRef.current.values()) {
        controller.abort();
      }
      hydrateAbortRef.current.clear();
      aimStartedRef.current = null;
    }
  }, [active]);

  const recordSessionLock = useCallback(
    (
      kind: SessionLock["kind"],
      key: string,
      label: string,
      faceUrl?: string | null,
      opts?: {
        force?: boolean;
        language?: string | null;
        packId?: string | null;
        note?: string | null;
      },
    ) => {
      const entry = sessionRef.current.tryLock(
        kind,
        key,
        label,
        faceUrl,
        Date.now(),
        opts,
      );
      if (entry) {
        setSessionLocks([...sessionRef.current.list()]);
        hapticLong();
      }
      return entry;
    },
    [],
  );

  const queueHydration = useCallback(
    (lock: SessionLock) => {
      const existing = hydrateAbortRef.current.get(lock.id);
      existing?.abort();
      const controller = new AbortController();
      hydrateAbortRef.current.set(lock.id, controller);

      const shelfRows = (shelves ?? []).map((shelf) => ({
        id: shelf.id,
        name: shelf.name,
        type: shelf.type,
        slug:
          "slug" in shelf
            ? ((shelf as { slug?: string | null }).slug ?? null)
            : null,
      }));

      setHydrations((prev) => ({
        ...prev,
        [lock.id]: {
          lockId: lock.id,
          kind: lock.kind,
          key: lock.key,
          title: lock.label || lock.key,
          imageUrl: lock.faceUrl ?? null,
          language: lock.language ?? null,
          packId: lock.packId ?? null,
          shelfType:
            lock.kind === "card" || lock.kind === "sealed" ? "tcg" : null,
          suggestedShelfId: null,
          shelfSure: false,
          owned: null,
          hits: [],
          selectedHitIndex: 0,
          status: "loading",
          metadataPreview: null,
        },
      }));

      void hydrateScanLock(lock, {
        shelves: shelfRows,
        preferredShelfId: preferredShelfId ?? null,
        pathname: pathname ?? null,
        signal: controller.signal,
        onProgress: (partial) => {
          if (controller.signal.aborted) return;
          setHydrations((prev) => ({ ...prev, [lock.id]: partial }));
          if (partial.title && partial.title !== lock.key) {
            sessionRef.current.patch(lock.id, {
              label: partial.title,
              faceUrl: partial.imageUrl,
            });
            setSessionLocks([...sessionRef.current.list()]);
          }
        },
      }).then((result) => {
        if (controller.signal.aborted) return;
        setHydrations((prev) => ({ ...prev, [lock.id]: result }));
        if (result.title) {
          sessionRef.current.patch(lock.id, {
            label: result.title,
            faceUrl: result.imageUrl,
          });
          setSessionLocks([...sessionRef.current.list()]);
        }
      });
    },
    [pathname, preferredShelfId, shelves],
  );

  useEffect(() => {
    if (!active || shelves === undefined) return;
    for (const lock of sessionLocks) {
      const status = hydrations[lock.id]?.status;
      if (status === "ready" || status === "loading" || status === "error") {
        continue;
      }
      if (hydrateAbortRef.current.has(lock.id)) continue;
      queueHydration(lock);
    }
  }, [active, sessionLocks, hydrations, queueHydration, shelves]);

  const handleBarcodeValue = useCallback(
    (raw: string) => {
      if (sessionRef.current.isCoolingDown("barcode", raw)) return;
      setBarcodePaused(true);
      setPhase("delivering");
      patchScanDebug({ phase: "delivering", confidence: "barcode" });
      void (async () => {
        try {
          const res = await fetch(
            `/api/identify/sealed-barcode?q=${encodeURIComponent(raw)}`,
            { cache: "no-store" },
          );
          if (res.ok) {
            const data = (await res.json()) as {
              confidence?: string;
              sealed?: {
                productKey?: string;
                packId?: string;
                name?: string;
                imageUrl?: string | null;
                language?: string | null;
              } | null;
            };
            if (
              data.confidence === "sure" &&
              data.sealed?.productKey &&
              !sessionRef.current.isCoolingDown(
                "sealed",
                data.sealed.productKey,
              )
            ) {
              if (
                recordSessionLock(
                  "sealed",
                  data.sealed.productKey,
                  data.sealed.name || data.sealed.productKey,
                  data.sealed.imageUrl,
                  {
                    packId: data.sealed.packId ?? null,
                    language: data.sealed.language ?? null,
                  },
                )
              ) {
                sessionRef.current.armCooldown("barcode", raw);
                return;
              }
            }
          }
        } catch {
          // Fall through to generic barcode lock.
        }
        if (sessionRef.current.isCoolingDown("barcode", raw)) return;
        recordSessionLock("barcode", raw, raw);
      })().finally(() => {
        window.setTimeout(() => {
          setBarcodePaused(false);
          setPhase("looking");
        }, 700);
      });
    },
    [recordSessionLock],
  );

  const commitCardToSession = useCallback(
    (printKey: string) => {
      const row =
        matches.find((m) => m.printKey === printKey) ?? matches[0] ?? null;
      if (!row) return;
      // Explicit tap always records a copy — cooldown only blocks auto-locks.
      // Title/face hydrate in the tray; language + packId travel with the lock.
      if (
        !recordSessionLock("card", row.printKey, row.printKey, row.faceUrl, {
          force: true,
          language: row.lang,
          packId: row.packId ?? null,
        })
      ) {
        return;
      }
      toast.success(t("scanner.addedKeepScanning"));
      setMatches([]);
      setProductMatches([]);
      setStable(null);
      setStableProduct(null);
      setIdentifyMiss(false);
      setPanel("camera");
      setPhase("looking");
      acceptRef.current = createAcceptState();
    },
    [matches, recordSessionLock, t],
  );

  const commitProductToSession = useCallback(
    (productKey: string) => {
      const row =
        productMatches.find((m) => m.productKey === productKey) ??
        productMatches[0] ??
        null;
      if (!row) return;
      if (
        !recordSessionLock(
          "sealed",
          row.productKey,
          row.productKey,
          row.faceUrl,
          {
            force: true,
            language: row.lang,
            packId: row.packId ?? null,
          },
        )
      ) {
        return;
      }
      toast.success(t("scanner.addedKeepScanning"));
      setMatches([]);
      setProductMatches([]);
      setStable(null);
      setStableProduct(null);
      setIdentifyMiss(false);
      setPanel("camera");
      setPhase("looking");
      acceptRef.current = createAcceptState();
    },
    [productMatches, recordSessionLock, t],
  );

  const undoSessionLock = useCallback((id: string) => {
    const before = sessionRef.current.list();
    const removedAt = before.findIndex((row) => row.id === id);
    hydrateAbortRef.current.get(id)?.abort();
    hydrateAbortRef.current.delete(id);
    if (!sessionRef.current.remove(id)) return;
    const remaining = [...sessionRef.current.list()];
    setSessionLocks(remaining);
    setHydrations((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    if (remaining.length === 0) {
      setReviewIndex(0);
      setPanel((panel) => (panel === "review" ? "camera" : panel));
      setPhase("looking");
    } else if (removedAt >= 0) {
      setReviewIndex((idx) => {
        if (idx > removedAt) return idx - 1;
        if (idx >= remaining.length) return remaining.length - 1;
        return idx;
      });
    }
    hapticShort();
  }, []);

  const finishBatch = useCallback(() => {
    if (!sessionRef.current.count()) return;
    setReviewIndex(0);
    setPanel("review");
    setManualOpen(false);
    setMatches([]);
    setProductMatches([]);
    setStable(null);
    setStableProduct(null);
  }, []);

  const exitReviewToHunt = useCallback(() => {
    setPanel("camera");
    setPhase("looking");
  }, []);

  const confirmManualLock = useCallback(
    (payload: ManualUnrecognizedPayload) => {
      const barcode = payload.barcode.replace(/\D/g, "");
      const title = payload.title.trim();
      const key = barcode || `manual:${Date.now()}`;
      const label = title || barcode || t("scanner.addManually");
      const kind = barcode.length >= 8 ? "barcode" : "manual";
      if (
        !recordSessionLock(kind, key, label, null, {
          force: true,
          note: title || null,
        })
      ) {
        return;
      }
      toast.success(t("scanner.addedKeepScanning"));
      setManualOpen(false);
      setIdentifyMiss(false);
      setPanel("camera");
      setPhase("looking");
      setBarcodePaused(false);
    },
    [recordSessionLock, t],
  );

  const consumeReviewHead = useCallback(() => {
    const lock = sessionLocks[reviewIndex];
    if (lock) {
      hydrateAbortRef.current.get(lock.id)?.abort();
      hydrateAbortRef.current.delete(lock.id);
      sessionRef.current.remove(lock.id);
      setHydrations((prev) => {
        const next = { ...prev };
        delete next[lock.id];
        return next;
      });
    }
    const remaining = [...sessionRef.current.list()];
    setSessionLocks(remaining);
    if (remaining.length === 0) {
      setReviewIndex(0);
      setPanel("camera");
      setPhase("looking");
      return;
    }
    setReviewIndex((idx) => Math.min(idx, remaining.length - 1));
  }, [reviewIndex, sessionLocks]);

  const handleReviewAdd = useCallback(() => {
    const lock = sessionLocks[reviewIndex];
    if (!lock) return;
    const hydrated = hydrations[lock.id];
    if (!hydrated || hydrated.status === "loading") {
      toast.message(t("scanner.searching"));
      return;
    }
    onCommitAdd(prefillFromHydrated(hydrated));
    consumeReviewHead();
  }, [
    consumeReviewHead,
    hydrations,
    onCommitAdd,
    reviewIndex,
    sessionLocks,
    t,
  ]);

  const handleReviewOpenOwned = useCallback(() => {
    const lock = sessionLocks[reviewIndex];
    if (!lock) return;
    const owned = hydrations[lock.id]?.owned;
    if (!owned) return;
    onOpenOwned(
      itemPath(
        { id: owned.shelfId, name: owned.shelfName || undefined },
        { id: owned.id, name: owned.name },
      ),
    );
    consumeReviewHead();
  }, [consumeReviewHead, hydrations, onOpenOwned, reviewIndex, sessionLocks]);

  const handleReviewCompleteOwned = useCallback(async () => {
    const lock = sessionLocks[reviewIndex];
    if (!lock || lock.kind !== "barcode") return;
    const owned = hydrations[lock.id]?.owned;
    if (!owned?.completable) return;
    try {
      await saveItem({
        id: owned.id,
        barcode: lock.key,
        currentShelfId: owned.shelfId,
        refreshMetadata: true,
      });
      toast.success(t("scanner.completeSuccess"));
      consumeReviewHead();
    } catch (error) {
      console.error(error);
      toast.error(t("scanner.completeFailed"));
    }
  }, [consumeReviewHead, hydrations, reviewIndex, sessionLocks, t]);

  const handleReviewReceiveAwaited = useCallback(async () => {
    const lock = sessionLocks[reviewIndex];
    if (!lock) return;
    const owned = hydrations[lock.id]?.owned;
    if (!owned?.receivable) return;
    try {
      await saveItem({
        id: owned.id,
        presence: "owned",
        ...(lock.kind === "barcode" && !owned.barcode?.trim()
          ? { barcode: lock.key }
          : {}),
        currentShelfId: owned.shelfId,
      } as Parameters<typeof saveItem>[0]);
      toast.success(t("scanner.receiveSuccess"));
      consumeReviewHead();
    } catch (error) {
      console.error(error);
      toast.error(t("scanner.receiveFailed"));
    }
  }, [consumeReviewHead, hydrations, reviewIndex, sessionLocks, t]);

  const applyIdentifyResult = useCallback(
    (
      next: CardLiveMatch[],
      products: ProductLiveMatch[],
      confidence: "sure" | "doubt" | "miss",
      kind: "card" | "product" | "doubt" | "miss",
      frame: number,
    ) => {
      setIdentifyMiss(confidence === "miss" && kind === "miss");
      setMatches(next);
      setProductMatches(products);

      if (kind === "product" && confidence === "sure" && products[0]) {
        const top = products[0];
        setStable(null);
        setStableProduct(top);
        if (!sessionRef.current.isCoolingDown("sealed", top.productKey)) {
          const aimMs =
            aimStartedRef.current != null
              ? Date.now() - aimStartedRef.current
              : null;
          patchScanDebug({
            aimToLockMs: aimMs,
            phase: "delivering",
            confidence,
            method: "product-embed",
          });
          recordSessionLock(
            "sealed",
            top.productKey,
            top.productKey,
            top.faceUrl,
            {
              language: top.lang,
              packId: top.packId ?? null,
            },
          );
          clearFocus();
          setStableProduct(null);
          setMatches([]);
          setProductMatches([]);
          setPanel("camera");
          setPhase("looking");
          acceptRef.current = createAcceptState();
          aimStartedRef.current = null;
          return;
        }
        setPhase("understanding");
        return;
      }

      const scores = next.map((m) => ({
        key: m.printKey,
        score: distanceToScore(m.distance, m.method),
      }));
      const decision = pickAlignedWinner(scores, artKeyOf);
      const margin = decision.winner
        ? decision.winner.score - decision.winner.rivalScore
        : 0;

      if (
        kind !== "card" ||
        confidence !== "sure" ||
        !decision.winner ||
        decision.refused
      ) {
        setStable(null);
        setStableProduct(null);
        const hasRows = next.length > 0 || products.length > 0;
        setPhase(hasRows ? "understanding" : "looking");
        patchScanDebug({
          phase: hasRows ? "understanding" : "looking",
          margin,
          runWeight: 0,
          confidence,
          method: next[0]?.method ?? products[0]?.method ?? "",
        });
        return;
      }

      const weight = alignedFrameWeight(decision.winner);
      const locked = observeWinner(
        acceptRef.current,
        frame,
        Date.now() / 1000,
        decision.winner,
        undefined,
        { weight },
      );
      const track = acceptRef.current.get(decision.winner.artKey);
      patchScanDebug({
        phase: locked ? "delivering" : "understanding",
        margin,
        runWeight: track?.runWeight ?? weight,
        confidence,
        method: next[0]?.method ?? "",
      });

      if (locked) {
        const top =
          next.find((m) => m.printKey === locked.key) ?? next[0] ?? null;
        if (top && !sessionRef.current.isCoolingDown("card", top.printKey)) {
          const aimMs =
            aimStartedRef.current != null
              ? Date.now() - aimStartedRef.current
              : null;
          patchScanDebug({ aimToLockMs: aimMs, phase: "delivering" });
          recordSessionLock("card", top.printKey, top.printKey, top.faceUrl, {
            language: top.lang,
            packId: top.packId ?? null,
          });
          clearFocus();
          setStable(null);
          setStableProduct(null);
          setMatches([]);
          setProductMatches([]);
          setPanel("camera");
          setPhase("looking");
          acceptRef.current = createAcceptState();
          aimStartedRef.current = null;
          return;
        }
      }
      setStable(null);
      setPhase("understanding");
    },
    [clearFocus, recordSessionLock],
  );

  const identifyBlob = useCallback(
    async (sample: IdentifySample, generation: number, frame: number) => {
      const started = performance.now();
      const { face: blob, band, bandHalfTurn } = sample;

      // OCR stage: native-res collector band (same frame as the face). Its
      // text feeds client identify *and* the server fallback.
      const ocr = await recognizeCollectorBandClient(blob, band, bandHalfTurn);
      const ocrDone = performance.now();
      if (generation !== genRef.current) return;

      // Full-client path first; server only if WASM/models/shards can't finish.
      try {
        const client = await identifyCardBlobClient(blob, { ocr });
        patchScanDebug({
          ocrMs: Math.round(ocrDone - started),
          embedMs: Math.round(performance.now() - ocrDone),
        });
        if (client && generation === genRef.current) {
          adaptiveRef.current.recordIdentifyMs(performance.now() - started);
          noteOcr({
            text: client.ocrText,
            engine: client.ocrEngine,
            status:
              client.ocrStatus === "ok"
                ? "ok"
                : client.ocrStatus === "empty"
                  ? "empty"
                  : "unavailable",
            words: client.ocrWords,
          });
          noteIdentify(
            {
              confidence: client.confidence,
              matches: client.matches.map((m) => ({
                printKey: m.printKey,
                distance: m.distance,
                method: "embed",
                packId: m.packId,
              })),
              bestEmbedDistance: client.bestEmbedDistance,
              path: "client",
            },
            performance.now() - started,
          );
          patchScanDebug({
            bestEmbedDistance: client.bestEmbedDistance,
            bestEmbedKey: client.bestEmbedKey ?? "",
            ocrPreview: client.ocrText.slice(0, 48) || client.ocrStatus,
          });
          if (videoRef.current) {
            publishOcrVision(
              videoRef.current,
              client.ocrWords,
              client.ocrText || client.ocrStatus,
              barcodeOverlayRef.current,
              lastCardAabbRef.current,
              client.ocrSourceWidth && client.ocrSourceHeight
                ? {
                    width: client.ocrSourceWidth,
                    height: client.ocrSourceHeight,
                  }
                : null,
            );
          }
          backoffUntilRef.current = 0;
          // Client "miss" still asks the server (full pack walk). The phone
          // shortlist can skip a small pack whose shard is resident but whose
          // centroid was far from a glare frame — server does not shortlist.
          // Product-sure from full-frame fuse is a complete client answer.
          if (client.confidence !== "miss" || client.kind === "product") {
            applyIdentifyResult(
              client.matches,
              client.products ?? [],
              client.confidence,
              client.kind ?? "card",
              frame,
            );
            return;
          }
          patchScanDebug({
            confidence: "miss",
            method: "client-embed",
            phase: "understanding",
          });
        }
      } catch {
        /* fall through to server fallback */
      }

      // Prefer the full frame: server classical dewarp recovers landscape
      // foil cards that the on-device face crop misses.
      const fallbackImage = sample.frame ?? blob;
      const body = new FormData();
      body.set(
        "image",
        new File([fallbackImage], `card-live-${Date.now()}.jpg`, {
          type: "image/jpeg",
        }),
      );
      body.set("lang", locale);
      body.set("fallback", "1");
      if (ocr.text) body.set("ocrText", ocr.text);
      let response: Response;
      try {
        response = await fetch("/api/identify/card-image?fallback=1", {
          method: "POST",
          body,
          // Dead/hung server must not freeze the live identify loop (iOS
          // "plantage" with missing thumbs while the tab stays up).
          signal: AbortSignal.timeout(8_000),
        });
      } catch {
        if (generation !== genRef.current) return;
        setPhase("looking");
        return;
      }
      adaptiveRef.current.recordIdentifyMs(performance.now() - started);
      if (generation !== genRef.current) return;
      const data = (await response.json()) as {
        matches?: CardLiveMatch[];
        products?: ProductLiveMatch[];
        kind?: "card" | "product" | "doubt" | "miss";
        confidence?: "sure" | "doubt" | "miss";
        method?: string;
        abstain?: string;
        bestEmbedDistance?: number | null;
        bestDhashDistance?: number | null;
        bestEmbedKey?: string | null;
        ocrText?: string | null;
        ocrStatus?: string | null;
        ocrEngine?: string | null;
        ocrSourceWidth?: number | null;
        ocrSourceHeight?: number | null;
        ocrWords?: Array<{
          text: string;
          x: number;
          y: number;
          width: number;
          height: number;
        }>;
      };
      noteIdentify(
        {
          confidence:
            data.confidence ?? (data.matches?.length ? "doubt" : "miss"),
          matches: (data.matches ?? []).map((m) => ({
            printKey: m.printKey,
            distance: m.distance,
            method: m.method === "dhash" ? "dhash" : "embed",
            packId: m.packId,
          })),
          bestEmbedDistance:
            typeof data.bestEmbedDistance === "number"
              ? data.bestEmbedDistance
              : null,
          path: "server",
        },
        performance.now() - started,
      );
      noteOcr({
        text: data.ocrText ?? "",
        engine: "ppocr-server",
        status: data.ocrStatus === "ok" ? "ok" : data.ocrText ? "ok" : "empty",
        words: data.ocrWords ?? [],
      });
      patchScanDebug({
        bestEmbedDistance:
          typeof data.bestEmbedDistance === "number"
            ? data.bestEmbedDistance
            : null,
        bestDhashDistance:
          typeof data.bestDhashDistance === "number"
            ? data.bestDhashDistance
            : null,
        bestEmbedKey: data.bestEmbedKey ?? "",
        ocrPreview:
          data.ocrText?.slice(0, 48) ||
          (data.ocrStatus && data.ocrStatus !== "ok" ? data.ocrStatus : ""),
      });
      if (videoRef.current) {
        publishOcrVision(
          videoRef.current,
          data.ocrWords ?? [],
          data.ocrText ||
            (data.ocrStatus && data.ocrStatus !== "ok" ? data.ocrStatus : ""),
          barcodeOverlayRef.current,
          lastCardAabbRef.current,
          data.ocrSourceWidth && data.ocrSourceHeight
            ? {
                width: data.ocrSourceWidth,
                height: data.ocrSourceHeight,
              }
            : null,
        );
      }
      if (!response.ok) {
        if (response.status === 429) {
          const retryRaw = response.headers.get("Retry-After");
          const retrySec = Math.max(5, Number(retryRaw) || 30);
          backoffUntilRef.current = Date.now() + retrySec * 1000;
          toast.error(t("scanner.cardRateLimited"));
        } else if (response.status >= 500) {
          toast.error(t("scanner.error"));
        }
        return;
      }
      backoffUntilRef.current = 0;
      const confidence =
        data.confidence ??
        (data.matches?.length || data.products?.length ? "doubt" : "miss");
      const kind =
        data.kind ??
        (data.products?.length && !data.matches?.length
          ? "product"
          : data.matches?.length
            ? "card"
            : "miss");
      applyIdentifyResult(
        data.matches ?? [],
        data.products ?? [],
        confidence,
        kind,
        frame,
      );
      if (!data.matches?.length && !data.products?.length) {
        patchScanDebug({
          confidence,
          method: data.method ?? data.abstain ?? "",
          phase: "looking",
        });
      }
    },
    [applyIdentifyResult, locale, noteIdentify, noteOcr, t],
  );

  /** Continuous vision overlay — frame-driven; keeps tracking during identify. */
  const updateLiveVision = useCallback(() => {
    const video = videoRef.current;
    if (!video?.videoWidth) return;

    const barcodeFresh = Date.now() - barcodeSeenAtRef.current < 2500;
    if (barcodeOverlayRef.current || barcodeFresh) {
      setQuadNorm(null);
      setSecondaryQuadsNorm([]);
      subjectsRef.current = [];
      lastCardAabbRef.current = null;
      lastCardCornersRef.current = null;
      return;
    }

    const tick = tickSubject(video);
    subjectsRef.current = tick.subjects;
    const primary = tick.primary;
    const secondaries = tick.subjects.slice(1).map((s) => s.cornersNorm);
    setSecondaryQuadsNorm(secondaries);

    if (primary?.usable && primary.aabb.width > 0) {
      lastCardAabbRef.current = primary.aabb;
      lastCardCornersRef.current = primary.cornersVideo;
      setQuadNorm(primary.cornersNorm);
      patchScanDebug({
        quadSource:
          primary.source === "classical"
            ? "classical"
            : primary.source === "onnx"
              ? "onnx"
              : "classical",
      });
      return;
    }
    if (primary?.cornersNorm?.length) {
      setQuadNorm(primary.cornersNorm);
      return;
    }
    lastCardAabbRef.current = null;
    lastCardCornersRef.current = null;
    setQuadNorm(null);
    if (!barcodeOverlayRef.current) {
      clearCardVisionOverlays(null);
    }
    patchScanDebug({ quadSource: "none" });
  }, [tickSubject]);

  /**
   * One identify sample. `force` is the user's tap: an explicit "now" that
   * skips the energy throttle and server backoff (never the in-flight guard).
   */
  const runCardSample = useCallback(
    async (opts?: { force?: boolean }) => {
      const video = videoRef.current;
      if (!video || inFlightRef.current) return;
      // Wait for the preparing screen to clear — no silent server thrash.
      if (!enginesReadyRef.current) return;
      if (!opts?.force) {
        if (Date.now() < backoffUntilRef.current) return;
        if (!allowIdentifyTick()) return;
      }

      const budget = getScanRuntime().budget;
      // Serialise with DocAligner / embed — force skips pace, never the slot.
      if (!tryAcquireInfer(budget)) return;

      const detectedRegion = lastCardAabbRef.current;
      const detectedCorners = lastCardCornersRef.current;
      const roi = sampleCardRoi(video, detectedRegion);
      if (!roi) {
        releaseInfer(budget);
        return;
      }

      // A flat/desaturated ROI is often the shared pack sleeve — but unique
      // versos (leaders, morphs) look the same to this heuristic and must
      // still go through identify. "Retournez" is only shown when identify
      // misses (scanHints + identifyMiss).
      const maybeBack = looksLikeCardBack(roi);
      if (maybeBack) {
        setGateHint("card_back");
        patchScanDebug({ gateHint: "card_back" });
      }

      const quality = evaluateQualityGates(roi);
      // Strong live edge hit → don't refuse identify on soft blur/glare gates;
      // the AABB crop is what the embed sees, and waiting for a perfect center-guide
      // pass was the "green box / no match" stall.
      const hardFail =
        quality.hint === "too_dark" ||
        quality.hint === "empty" ||
        quality.hint === "too_far" ||
        quality.hint === "too_small";
      const allowIdentify =
        quality.ok || (Boolean(detectedRegion) && !hardFail);

      setGateHint(allowIdentify ? "ok" : quality.hint);
      patchScanDebug({
        gateHint: allowIdentify ? "ok" : quality.hint,
        blurVariance: quality.blurVariance,
        meanLuminance: quality.meanLuminance,
        glareFraction: quality.glareFraction,
      });
      adaptiveRef.current.noteAim(allowIdentify);
      const profile = adaptiveRef.current.profile();
      patchScanDebug({
        meanIdentifyMs: Math.round(profile.meanIdentifyMs),
        idleBackoff: profile.idleBackoffMs > 0,
      });

      if (!allowIdentify) {
        releaseInfer(budget);
        setIdentifyMiss(false);
        setPhase("looking");
        return;
      }

      if (aimStartedRef.current == null) aimStartedRef.current = Date.now();
      setIdentifyMiss(false);
      setPhase((p) => (p === "delivering" ? p : "understanding"));

      inFlightRef.current = true;
      setSampling(true);
      const generation = ++genRef.current;
      const frame = ++frameRef.current;
      try {
        // Rectify the live quad when it looks like one card (any tilt); the
        // AABB crop is only the fallback for a missing / implausible quad.
        const rectified = detectedCorners
          ? await grabRectifiedSample(video, detectedCorners)
          : null;
        const [blob, band, bandHalfTurn, frameBlob] = rectified
          ? [
              rectified.face.blob,
              rectified.band,
              rectified.bandHalfTurn,
              await grabVideoFrameBlob(video),
            ]
          : await Promise.all([
              grabFinderBlob(video, detectedRegion),
              grabCollectorBandBlob(video, detectedRegion),
              Promise.resolve(null),
              grabVideoFrameBlob(video),
            ]);
        patchScanDebug({ faceCrop: rectified ? "rectified" : "aabb" });
        if (!blob || generation !== genRef.current) return;

        burstRef.current.open();
        const maybe = burstRef.current.push(
          { face: blob, band, bandHalfTurn, frame: frameBlob },
          quality.blurVariance,
        );
        const chosen = maybe ?? burstRef.current.close();
        if (!chosen || generation !== genRef.current) return;
        await identifyBlob(chosen.payload, generation, frame);
      } catch {
        /* soft */
      } finally {
        releaseInfer(budget);
        inFlightRef.current = false;
        if (generation === genRef.current) setSampling(false);
      }
    },
    [allowIdentifyTick, identifyBlob],
  );

  // Warm the on-device stack as soon as the scanner opens — not after the
  // camera permission round-trip. Fail open so a download glitch never
  // traps the user on the preparing screen.
  // Scanner opened: show the on-device stack state during render.
  const [enginesCheckedFor, setEnginesCheckedFor] = useState(active);
  if (active !== enginesCheckedFor) {
    setEnginesCheckedFor(active);
    if (active) setEnginesReady(isScanRuntimeReady());
  }

  useEffect(() => {
    if (!active) return;
    if (isScanRuntimeReady()) {
      enginesReadyRef.current = true;
      return;
    }
    enginesReadyRef.current = false;
    let cancelled = false;
    void bootScanRuntime([])
      .catch(() => null)
      .then(() => {
        if (cancelled) return;
        enginesReadyRef.current = true;
        setEnginesReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [active]);

  // Vision overlay — one classical pass per presented frame; skip if busy.
  useEffect(() => {
    if (!active || !live) return;
    const video = videoRef.current;
    const loop = startVideoFrameLoop(video, () => {
      const now = performance.now();
      fpsTimesRef.current.push(now);
      fpsTimesRef.current = fpsTimesRef.current.filter((t0) => now - t0 < 1000);
      patchScanDebug({ fps: fpsTimesRef.current.length });
      updateLiveVision();
    });
    return () => loop.stop();
  }, [active, live, updateLiveVision]);

  // Barcode — dedicated high-frequency loop. Never blocked by tap-to-scan / OCR.
  useEffect(() => {
    if (!active || !live || barcodePaused) return;
    if (!isBarcodeDetectorSupported()) return;

    let timer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const schedule = (ms: number) => {
      if (cancelled) return;
      timer = setTimeout(() => void tick(), ms);
    };

    const tick = async () => {
      if (cancelled) return;
      const video = videoRef.current;
      if (!video?.videoWidth) {
        schedule(BARCODE_TICK_MS);
        return;
      }
      try {
        const hit = await detectBarcodeHitFromVideo(video);
        if (cancelled) return;
        if (hit) {
          let barcodeOverlay: ScanVisionRect | null = null;
          if (hit.box) {
            const mapped = mapVideoRectToObjectCover(video, hit.box);
            if (mapped) {
              barcodeOverlay = {
                id: "barcode",
                label: `barcode · ${hit.value}`,
                ...mapped,
                tone: "barcode",
              };
            }
          } else {
            barcodeOverlay = {
              id: "barcode",
              label: `barcode · ${hit.value}`,
              x: 0.14,
              y: 0.42,
              w: 0.72,
              h: 0.16,
              tone: "barcode",
            };
          }
          barcodeOverlayRef.current = barcodeOverlay;
          barcodeSeenAtRef.current = Date.now();
          onnxGenRef.current += 1;
          setQuadNorm(null);
          clearCardVisionOverlays(barcodeOverlay);
          setIdentifyMiss(false);
          // Pause card identify briefly so we don't race the same frame.
          genRef.current += 1;
          inFlightRef.current = false;
          noteBarcode(hit.value, getBarcodeDetectorSource());
          handleBarcodeValue(hit.value);
          schedule(SAMPLE_STABLE_MS);
          return;
        }
        if (barcodeOverlayRef.current) {
          barcodeOverlayRef.current = null;
          const snap = getScanDebugSnapshot();
          patchScanDebug({
            overlays: snap.overlays.filter((o) => o.id !== "barcode"),
          });
        }
      } catch {
        /* soft */
      }
      schedule(BARCODE_TICK_MS);
    };

    void tick();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [active, live, barcodePaused, handleBarcodeValue, noteBarcode]);

  // Card identify loop — one sample at a time; pace = measured duration.
  useEffect(() => {
    if (!active || !live) return;

    let timer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const schedule = (ms: number) => {
      if (cancelled) return;
      timer = setTimeout(() => void tick(), ms);
    };

    const tick = async () => {
      if (cancelled) return;

      // Fresh barcode lock → skip card for a beat.
      if (Date.now() - barcodeSeenAtRef.current < 900) {
        schedule(SAMPLE_STABLE_MS);
        return;
      }

      const startedAt = performance.now();
      await runCardSample();
      const elapsed = performance.now() - startedAt;
      const mean = adaptiveRef.current.profile().meanIdentifyMs;
      const idle = adaptiveRef.current.profile().idleBackoffMs;
      // After a session lock, pause briefly then hunt the next ranked card.
      if (stable) {
        schedule(SAMPLE_STABLE_MS);
        return;
      }
      // Pace from measured cost: wait out the remainder of the mean (0 → ASAP).
      const pace = Math.max(0, (mean || elapsed) - elapsed) + idle;
      schedule(pace);
    };

    void tick();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      genRef.current += 1;
      inFlightRef.current = false;
    };
  }, [active, live, runCardSample, stable]);

  const identifyFile = useCallback(
    async (file: File) => {
      setSampling(true);
      const generation = ++genRef.current;
      acceptRef.current = createAcceptState();
      try {
        // Server PP-OCR on collector band — no client Tesseract.
        const body = new FormData();
        body.set("image", file);
        body.set("source", "gallery");
        body.set("lang", locale);
        const response = await fetch("/api/identify/card-image", {
          method: "POST",
          body,
        });
        if (generation !== genRef.current) return;
        const data = (await response.json()) as {
          matches?: CardLiveMatch[];
          products?: ProductLiveMatch[];
          kind?: "card" | "product" | "doubt" | "miss";
          confidence?: "sure" | "doubt" | "miss";
          ocrText?: string | null;
        };
        if (!response.ok) {
          toast.error(
            response.status === 429
              ? t("scanner.cardRateLimited")
              : t("scanner.error"),
          );
          return;
        }
        if (data.ocrText) {
          patchScanDebug({ ocrPreview: data.ocrText.slice(0, 48) });
        }
        const next = data.matches ?? [];
        const products = data.products ?? [];
        const confidence = data.confidence ?? "doubt";
        const kind =
          data.kind ??
          (products.length && !next.length
            ? "product"
            : next.length
              ? "card"
              : "miss");
        applyIdentifyResult(
          next,
          products,
          confidence,
          kind,
          ++frameRef.current,
        );
        if (confidence === "sure" && kind === "card" && next[0]) {
          setStable(next[0]);
          setPhase("delivering");
        }
        if (confidence === "sure" && kind === "product" && products[0]) {
          setStableProduct(products[0]);
          setPhase("delivering");
        }
        // Empty match → identifyMiss + overlay hint + in-chrome CTA (no toast).
      } catch {
        toast.error(t("scanner.error"));
      } finally {
        if (generation === genRef.current) setSampling(false);
      }
    },
    [applyIdentifyResult, locale, t],
  );

  const toggleTorch = useCallback(async () => {
    const track = getVideoTrack(streamRef.current);
    if (!track) return;
    const next = !torchOn;
    const ok = await applyTorch(track, next);
    if (ok) {
      setTorchOn(next);
      hapticShort();
    }
  }, [torchOn]);

  const zoomRange = resolveZoomRange(caps);

  const setZoomClamped = useCallback(
    async (value: number) => {
      const clamped = Math.min(zoomRange.max, Math.max(zoomRange.min, value));
      if (zoomRange.mode === "native") {
        const track = getVideoTrack(streamRef.current);
        if (!track) return;
        if (!(await applyZoom(track, clamped))) return;
      }
      zoomRef.current = clamped;
      setZoom(clamped);
    },
    [zoomRange.max, zoomRange.min, zoomRange.mode],
  );

  // Pinch + wheel zoom (native track or CSS digital fallback).
  useEffect(() => {
    const el = cameraShellRef.current;
    if (!el) return;

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      void setZoomClamped(
        nextZoomFromWheel(zoomRef.current, event.deltaY, {
          min: zoomRange.min,
          max: zoomRange.max,
          step: zoomRange.step,
        }),
      );
    };

    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 2) {
        pinchRef.current = null;
        return;
      }
      pinchRef.current = {
        startDist: touchDistance(event.touches[0]!, event.touches[1]!),
        startZoom: zoomRef.current,
      };
    };

    const onTouchMove = (event: TouchEvent) => {
      if (event.touches.length !== 2 || !pinchRef.current) return;
      event.preventDefault();
      const dist = touchDistance(event.touches[0]!, event.touches[1]!);
      void setZoomClamped(
        nextZoomFromPinch(
          pinchRef.current.startZoom,
          pinchRef.current.startDist,
          dist,
          { min: zoomRange.min, max: zoomRange.max },
        ),
      );
    };

    const onTouchEnd = () => {
      pinchRef.current = null;
    };

    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("touchend", onTouchEnd);
    el.addEventListener("touchcancel", onTouchEnd);
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", onTouchEnd);
      el.removeEventListener("touchcancel", onTouchEnd);
    };
  }, [setZoomClamped, zoomRange.max, zoomRange.min, zoomRange.step]);

  const showCamera = active && !isCameraUnavailable && !isCheckingCamera;
  const hasCardMatches = matches.length > 0 || productMatches.length > 0;
  const reviewOpen = panel === "review";
  const resultsOpen = hasCardMatches && panel === "results" && !reviewOpen;
  const cameraCompact = resultsOpen || reviewOpen;
  const reviewLock = reviewOpen ? (sessionLocks[reviewIndex] ?? null) : null;
  const reviewHydrated = reviewLock ? hydrations[reviewLock.id] : null;

  const matchesFp = [
    ...matches.map((m) => `c:${m.printKey}`),
    ...productMatches.map((m) => `p:${m.productKey}`),
  ].join("|");
  // New matches open the results panel, none sends back to the camera —
  // decided during render (no effect pass).
  const panelFp = hasCardMatches ? matchesFp : "";
  const [panelFpSeen, setPanelFpSeen] = useState("");
  if (panelFp !== panelFpSeen) {
    setPanelFpSeen(panelFp);
    setPanel(panelFp ? "results" : "camera");
  }

  const overlayHint = scanOverlayHint(
    t,
    gateHint,
    phase,
    "auto",
    identifyMiss,
    hasCardMatches,
  );

  const expandCamera = useCallback(() => {
    setPanel("camera");
  }, []);

  const openResults = useCallback(() => {
    if (hasCardMatches) setPanel("results");
  }, [hasCardMatches]);

  const clearLongPress = useCallback(() => {
    if (longPressRef.current) {
      clearTimeout(longPressRef.current);
      longPressRef.current = null;
    }
  }, []);

  const startDebugLongPress = useCallback(() => {
    clearLongPress();
    longPressRef.current = setTimeout(() => {
      setScanDebugEnabled(!isScanDebugEnabled());
      hapticShort();
    }, 900);
  }, [clearLongPress]);

  const cameraShellClass = cn(
    "relative overflow-hidden bg-black touch-none transition-[flex-basis,min-height,max-height] duration-300 ease-out",
    cameraClassName,
    cameraCompact
      ? "shrink-0 basis-[28vh] min-h-[140px] max-h-[220px] cursor-pointer"
      : // Full remaining dialog height on open — no artificial 42vh floor that
        // left a dead band under the viewfinder before the first match.
        "flex-1 min-h-0 basis-auto",
  );

  return (
    <div className="relative flex flex-col h-full min-h-0 bg-black text-white">
      {showCamera ? (
        <div
          ref={cameraShellRef}
          className={cameraShellClass}
          onClick={cameraCompact ? expandCamera : undefined}
          role={cameraCompact ? "button" : undefined}
          tabIndex={cameraCompact ? 0 : undefined}
          onKeyDown={
            cameraCompact
              ? (e) => {
                  if (e.key === "Enter" || e.key === " ") expandCamera();
                }
              : undefined
          }
          onPointerDown={cameraCompact ? undefined : startDebugLongPress}
          onPointerUp={clearLongPress}
          onPointerLeave={clearLongPress}
          onPointerCancel={clearLongPress}
          aria-label={cameraCompact ? t("scanner.expandCamera") : undefined}
        >
          <video
            ref={videoRef}
            className="absolute inset-0 size-full object-cover origin-center will-change-transform"
            style={
              zoomRange.mode === "digital" && zoom > 1
                ? { transform: `scale(${zoom})` }
                : undefined
            }
            playsInline
            muted
            autoPlay
          />
          {(starting || !live || !enginesReady) && (
            <div
              className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-black/80 px-6 text-center"
              role="status"
              aria-live="polite"
              data-preparing={
                !starting && live && !enginesReady ? "engines" : "camera"
              }
            >
              <span
                className="inline-flex items-center gap-1.5"
                aria-hidden="true"
              >
                <span className="size-1.5 rounded-full bg-white/90 motion-safe:animate-pulse" />
                <span
                  className="size-1.5 rounded-full bg-white/90 motion-safe:animate-pulse"
                  style={{ animationDelay: "140ms" }}
                />
                <span
                  className="size-1.5 rounded-full bg-white/90 motion-safe:animate-pulse"
                  style={{ animationDelay: "280ms" }}
                />
              </span>
              <p className="text-xs text-white/75 leading-snug">
                {starting || !live
                  ? t("scanner.cardCameraStarting")
                  : t("scanner.enginesPreparing")}
              </p>
            </div>
          )}
          {cameraCompact ? (
            <div className="absolute inset-0 z-10 pointer-events-none bg-gradient-to-t from-black/55 via-transparent to-transparent flex items-end justify-center pb-2.5">
              <span className="text-[10px] font-medium text-white/80">
                {t("scanner.expandCamera")}
              </span>
            </div>
          ) : enginesReady ? (
            <ScanOverlay
              mode="auto"
              phase={phase}
              hint={overlayHint}
              quadNorm={quadNorm}
              secondaryQuadsNorm={secondaryQuadsNorm}
              sampling={sampling}
              zoom={zoom}
              onTapAt={(nx, ny) => {
                const hit = pickSubjectAtNorm(subjectsRef.current, nx, ny);
                if (!hit) return false;
                const primary = subjectsRef.current[0];
                if (primary && hit.key === primary.key) return false;
                promoteFocus(hit.key);
                lastCardAabbRef.current = hit.aabb;
                lastCardCornersRef.current = hit.cornersVideo;
                setQuadNorm(hit.cornersNorm);
                void runCardSample({ force: true });
                return true;
              }}
              onTap={() => void runCardSample({ force: true })}
            />
          ) : null}

          <div
            className="absolute inset-x-3 z-30 flex items-start justify-between gap-2 pointer-events-none top-[max(0.75rem,env(safe-area-inset-top))]"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => {
                setScanDebugEnabled(!isScanDebugEnabled());
                hapticShort();
              }}
              className={cn(
                "pointer-events-auto size-9 shrink-0 rounded-full backdrop-blur-sm flex items-center justify-center cursor-pointer",
                debugEnabled
                  ? "bg-emerald-500/80 text-white"
                  : "bg-black/40 text-white",
              )}
              aria-label={t("scanner.debug")}
              aria-pressed={debugEnabled}
            >
              <Bug className="size-4" />
            </button>
            {onClose ? (
              <button
                type="button"
                onClick={onClose}
                className="pointer-events-auto size-9 shrink-0 rounded-full bg-black/40 backdrop-blur-sm text-white flex items-center justify-center cursor-pointer"
                aria-label={t("common.close")}
              >
                <X className="size-4" />
              </button>
            ) : null}
          </div>

          {!manualOpen && panel === "camera" ? (
            <div className="absolute inset-x-0 z-30 grid grid-cols-[1fr_auto_1fr] items-center pointer-events-none px-6 bottom-[max(1.25rem,env(safe-area-inset-bottom))]">
              <div className="pointer-events-none flex justify-end pr-3">
                <button
                  type="button"
                  onClick={() => void toggleTorch()}
                  disabled={!caps.torch}
                  className="pointer-events-auto size-11 shrink-0 rounded-full bg-black/40 backdrop-blur-sm text-white flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                  aria-label={t("scanner.torch")}
                  aria-pressed={torchOn}
                  aria-disabled={!caps.torch}
                >
                  {torchOn ? (
                    <Flashlight className="size-5" />
                  ) : (
                    <FlashlightOff className="size-5" />
                  )}
                </button>
              </div>
              <button
                type="button"
                onClick={() => setManualOpen(true)}
                className="pointer-events-auto size-16 rounded-full bg-white text-zinc-950 shadow-lg flex items-center justify-center cursor-pointer"
                aria-label={t("scanner.addManually")}
              >
                <Plus className="size-8" strokeWidth={2.25} />
              </button>
              <div className="pointer-events-none flex justify-start pl-3">
                <label className="pointer-events-auto size-11 shrink-0 rounded-full bg-black/40 backdrop-blur-sm flex items-center justify-center cursor-pointer">
                  <ImageIcon className="size-5 text-white/90" />
                  <span className="sr-only">{t("scanner.cardPickPhoto")}</span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="sr-only"
                    onChange={(event) => {
                      const file = event.target.files?.[0] ?? null;
                      event.target.value = "";
                      if (file) void identifyFile(file);
                    }}
                  />
                </label>
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="flex-1 flex items-center justify-center text-sm text-white/60 px-6 text-center">
          {t("scanner.error")}
        </div>
      )}

      {hasCardMatches && panel === "camera" ? (
        <button
          type="button"
          onClick={openResults}
          className="shrink-0 mx-4 mt-3 mb-2 h-11 rounded-full bg-white text-zinc-950 text-sm font-semibold cursor-pointer"
        >
          {t("scanner.resultsPeek", {
            count: matches.length + productMatches.length,
          })}
        </button>
      ) : null}

      {resultsOpen ? (
        <div className="flex-1 min-h-0 flex flex-col bg-background text-foreground rounded-t-3xl overflow-hidden">
          <button
            type="button"
            className="w-full pt-3 pb-2 shrink-0 cursor-pointer"
            onClick={expandCamera}
            aria-label={t("scanner.expandCamera")}
          >
            <div className="mx-auto h-1 w-10 rounded-full bg-border" />
          </button>
          <div className="px-4 pb-2 shrink-0">
            <p className="text-xs text-muted-foreground">
              {stable ||
              stableProduct ||
              (matches.length + productMatches.length === 1 &&
                !(matches[0]?.ambiguous || productMatches[0]?.ambiguous))
                ? t("scanner.cardConfirmHint")
                : matches.length + productMatches.length > 1 ||
                    matches.some((m) => m.ambiguous) ||
                    productMatches.some((m) => m.ambiguous)
                  ? t("scanner.cardDoubtHint")
                  : t("scanner.cardSearching")}
            </p>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto px-4 pb-4 space-y-3">
            <div
              className="flex gap-3 overflow-x-auto pb-1 snap-x snap-mandatory [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              role="list"
              aria-label={t("scanner.cardCarouselLabel")}
            >
              {productMatches.map((row, index) => {
                const suggestedKey =
                  stableProduct?.productKey ?? productMatches[0]?.productKey;
                const isBest = row.productKey === suggestedKey && !stable;
                return (
                  <button
                    key={`product:${row.productKey}:${row.lang}:${index}`}
                    type="button"
                    role="listitem"
                    onClick={() => commitProductToSession(row.productKey)}
                    className={cn(
                      "snap-center shrink-0 w-[108px] rounded-2xl border bg-card overflow-hidden text-left cursor-pointer",
                      isBest
                        ? "border-primary ring-2 ring-primary/35"
                        : "border-border",
                    )}
                  >
                    <div className="aspect-[3/4] bg-muted relative">
                      {row.faceUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={row.faceUrl}
                          alt={row.productKey}
                          className="absolute inset-0 size-full object-cover"
                          onError={(e) => {
                            e.currentTarget.style.display = "none";
                          }}
                        />
                      ) : (
                        <div className="absolute inset-0 flex items-center justify-center text-[10px] text-muted-foreground p-2 text-center">
                          {row.productKey}
                        </div>
                      )}
                    </div>
                    <div className="px-2 py-1.5">
                      <p className="text-[10px] font-bold truncate leading-tight">
                        {row.slug || row.productKey}
                      </p>
                    </div>
                  </button>
                );
              })}
              {matches.map((row, index) => {
                const suggestedKey = stable?.printKey ?? matches[0]?.printKey;
                const isBest = row.printKey === suggestedKey && !stableProduct;
                return (
                  <button
                    key={`${row.printKey}:${row.lang}:${index}`}
                    type="button"
                    role="listitem"
                    onClick={() => commitCardToSession(row.printKey)}
                    className={cn(
                      "snap-center shrink-0 w-[108px] rounded-2xl border bg-card overflow-hidden text-left cursor-pointer",
                      isBest
                        ? "border-primary ring-2 ring-primary/35"
                        : "border-border",
                    )}
                  >
                    <div className="aspect-[63/88] bg-muted relative">
                      {row.faceUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={row.faceUrl}
                          alt={row.printKey}
                          className="absolute inset-0 size-full object-cover"
                          onError={(e) => {
                            e.currentTarget.style.display = "none";
                          }}
                        />
                      ) : (
                        <div className="absolute inset-0 flex items-center justify-center text-[10px] text-muted-foreground p-2 text-center">
                          {row.printKey}
                        </div>
                      )}
                    </div>
                    <div className="px-2 py-1.5">
                      <p className="text-[10px] font-bold truncate leading-tight">
                        {row.printKey}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
            {stableProduct || productMatches[0] ? (
              <button
                type="button"
                onClick={() =>
                  commitProductToSession(
                    (stableProduct ?? productMatches[0])!.productKey,
                  )
                }
                className="w-full h-12 rounded-2xl text-sm font-bold bg-primary text-primary-foreground cursor-pointer"
              >
                {t("scanner.cardConfirm")}
              </button>
            ) : matches[0] ? (
              <button
                type="button"
                onClick={() => commitCardToSession(matches[0]!.printKey)}
                className="w-full h-12 rounded-2xl text-sm font-bold bg-primary text-primary-foreground cursor-pointer"
              >
                {t("scanner.cardConfirm")}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {reviewOpen && reviewLock ? (
        <div className="flex-1 min-h-0 flex flex-col bg-background text-foreground rounded-t-3xl overflow-hidden">
          <div className="px-4 pt-4 pb-2 space-y-1 shrink-0">
            <p className="text-sm font-bold">
              {t("scanner.sessionReviewTitle")}
            </p>
            <p className="text-xs text-muted-foreground">
              {t("scanner.sessionReviewHint")}
            </p>
            <p className="text-[10px] text-muted-foreground">
              {reviewIndex + 1} / {sessionLocks.length}
            </p>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto px-4 pb-3 space-y-3">
            <div className="flex gap-2 overflow-x-auto">
              {sessionLocks.map((lock, index) => (
                <ScanSessionMiniCard
                  key={lock.id}
                  hydrated={hydrations[lock.id]}
                  label={lock.label}
                  faceUrl={lock.faceUrl}
                  ownedLabel={t("scanner.owned")}
                  removeLabel={t("scanner.sessionUndo")}
                  selected={index === reviewIndex}
                  onClick={() => setReviewIndex(index)}
                  onRemove={() => undoSessionLock(lock.id)}
                />
              ))}
            </div>
            {reviewHydrated && reviewHydrated.hits.length > 1 ? (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-muted-foreground">
                  {t("scanner.pickMatch")}
                </p>
                <div className="flex gap-2 overflow-x-auto">
                  {reviewHydrated.hits.map((hit, index) => (
                    <button
                      key={`${hit.title}:${index}`}
                      type="button"
                      onClick={() =>
                        setHydrations((prev) => {
                          const current = prev[reviewLock.id];
                          if (!current) return prev;
                          return {
                            ...prev,
                            [reviewLock.id]: {
                              ...current,
                              selectedHitIndex: index,
                              title: hit.title,
                              imageUrl: hit.imageUrl,
                              metadataPreview: hit.metadataPreview,
                            },
                          };
                        })
                      }
                      className={cn(
                        "shrink-0 w-28 rounded-xl border overflow-hidden text-left cursor-pointer",
                        reviewHydrated.selectedHitIndex === index
                          ? "border-primary ring-2 ring-primary/30"
                          : "border-border",
                      )}
                    >
                      <div className="aspect-square bg-muted relative">
                        {hit.imageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={hit.imageUrl}
                            alt=""
                            className="absolute inset-0 size-full object-cover"
                          />
                        ) : null}
                      </div>
                      <p className="px-2 py-1 text-[10px] font-medium truncate">
                        {hit.title}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            <div className="rounded-2xl border border-border p-3 space-y-1">
              <p className="text-sm font-semibold truncate">
                {reviewHydrated?.title || reviewLock.label}
              </p>
              <p className="text-[11px] text-muted-foreground uppercase">
                {reviewLock.kind}
              </p>
              {reviewHydrated?.owned ? (
                <p
                  className={
                    reviewHydrated.owned.receivable
                      ? "text-xs text-amber-700 dark:text-amber-400"
                      : "text-xs text-emerald-600 dark:text-emerald-400"
                  }
                >
                  {reviewHydrated.owned.receivable
                    ? t("scanner.awaitedHint").replace(
                        "{shelf}",
                        reviewHydrated.owned.shelfName || "Placarr",
                      )
                    : reviewHydrated.owned.completable
                      ? t("scanner.alreadyIncomplete").replace(
                          "{shelf}",
                          reviewHydrated.owned.shelfName || "Placarr",
                        )
                      : `${t("scanner.alreadyIn")} ${reviewHydrated.owned.shelfName || ""}`}
                </p>
              ) : null}
            </div>
          </div>
          <div className="p-4 flex flex-col gap-2 border-t border-border shrink-0">
            {reviewHydrated?.owned?.receivable ? (
              <>
                <button
                  type="button"
                  onClick={() => void handleReviewReceiveAwaited()}
                  className="w-full h-11 rounded-xl bg-primary text-primary-foreground text-sm font-bold cursor-pointer"
                >
                  {t("scanner.sessionReceive")}
                </button>
                <button
                  type="button"
                  onClick={handleReviewOpenOwned}
                  className="w-full h-11 rounded-xl border border-border text-sm font-semibold cursor-pointer"
                >
                  {t("scanner.sessionOpenOwned")}
                </button>
                <button
                  type="button"
                  onClick={handleReviewAdd}
                  className="w-full h-11 rounded-xl border border-border text-sm font-semibold cursor-pointer"
                >
                  {t("scanner.sessionAddCopy")}
                </button>
              </>
            ) : reviewHydrated?.owned ? (
              <>
                <button
                  type="button"
                  onClick={handleReviewOpenOwned}
                  className="w-full h-11 rounded-xl bg-primary text-primary-foreground text-sm font-bold cursor-pointer"
                >
                  {t("scanner.sessionOpenOwned")}
                </button>
                {reviewHydrated.owned.completable ? (
                  <button
                    type="button"
                    onClick={() => void handleReviewCompleteOwned()}
                    className="w-full h-11 rounded-xl border border-border text-sm font-semibold cursor-pointer"
                  >
                    {t("scanner.sessionComplete")}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleReviewAdd}
                    className="w-full h-11 rounded-xl border border-border text-sm font-semibold cursor-pointer"
                  >
                    {t("scanner.sessionAddCopy")}
                  </button>
                )}
              </>
            ) : (
              <button
                type="button"
                onClick={handleReviewAdd}
                className="w-full h-11 rounded-xl bg-primary text-primary-foreground text-sm font-bold cursor-pointer"
              >
                {t("scanner.sessionAdd")}
              </button>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={consumeReviewHead}
                className="flex-1 h-10 rounded-xl border border-border text-sm font-semibold cursor-pointer"
              >
                {t("scanner.sessionSkip")}
              </button>
              <button
                type="button"
                onClick={exitReviewToHunt}
                className="flex-1 h-10 rounded-xl border border-border text-sm font-semibold cursor-pointer"
              >
                {t("scanner.sessionReviewBack")}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {!reviewOpen && sessionLocks.length > 0 ? (
        <div className="shrink-0 border-t border-white/10 bg-black/90 px-3 py-3 space-y-2">
          <div className="flex gap-2 overflow-x-auto pb-0.5">
            {sessionLocks.slice(0, 12).map((lock) => (
              <ScanSessionMiniCard
                key={lock.id}
                compact
                hydrated={hydrations[lock.id]}
                label={lock.label}
                faceUrl={lock.faceUrl}
                ownedLabel={t("scanner.owned")}
                removeLabel={t("scanner.sessionUndo")}
                onRemove={() => undoSessionLock(lock.id)}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={finishBatch}
            className="w-full h-11 rounded-2xl text-sm font-bold bg-white text-zinc-950 cursor-pointer"
          >
            {t("scanner.sessionDone", { count: sessionLocks.length })}
          </button>
        </div>
      ) : null}

      <ManualUnrecognizedSheet
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        onConfirm={confirmManualLock}
      />
    </div>
  );
}
