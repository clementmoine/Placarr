"use client";
import { scanBlackBox } from "@/lib/client/scan/scanBlackBox";

/**
 * Unified live scanner — one MediaStream, always Auto (barcode + card).
 * Lens-minimal chrome: pinch/wheel zoom, no mode switch. Never auto-adds.
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useQuery } from "@tanstack/react-query";

import { type ScanPhase } from "./ScanOverlay";
import { useLocale } from "@/lib/client/providers/LocaleProvider";
import { useScannerCamera } from "@/lib/client/hooks/useScannerCamera";
import { getShelves } from "@/lib/api/shelves";
import {
  hydrateScanLock,
  type HydratedScanLock,
} from "@/lib/client/scan/hydrateScanLock";
import { AdaptivePerf } from "@/lib/client/scan/adaptivePerf";
import {
  applyContinuousFocus,
  getVideoTrack,
  summarizeCameraCapabilities,
} from "@/lib/client/scan/cameraControls";
import { hapticLong } from "@/lib/client/scan/haptics";
import { isScanRuntimeReady } from "@/lib/client/scan/scanRuntime";
import {
  useScanPipeline,
  type LiveSubjectHit,
} from "@/lib/client/scan/useScanPipeline";
import { type QualityHint } from "@/lib/client/scan/qualityGates";
import {
  createAcceptState,
  type AcceptState,
} from "@/lib/client/scan/scanAccept";
import {
  isScanDebugEnabled,
  resetScanDebug,
  subscribeScanDebug,
} from "@/lib/client/scan/scanDebugStore";
import { ScanSession, type SessionLock } from "@/lib/client/scan/scanSession";
import { type ScanVisionRect } from "@/lib/client/scan/scanVisionOverlay";
import { SharpestBurst } from "@/lib/client/scan/sharpestBurst";
import { type VideoRegion } from "./scanCaptureMath";

import {
  IdentifySample,
  CardLiveMatch,
  ProductLiveMatch,
} from "./scanCaptureShared";
import type { ScanCaptureBase } from "./scanCaptureTypes";

type Ctx = ScanCaptureBase;

/** Caméra, références et état de la capture ; verrous de session et hydratation des objets reconnus. */
export function useScanCaptureState(ctx: Ctx) {
  const { active, pathname, preferredShelfId } = ctx;
  const { t, locale } = useLocale();
  // The OCR band grab needs the footer pixels at native resolution.
  const { showCamera, videoRef, stream, live } = useScannerCamera(active, {
    width: 1920,
    height: 1080,
    scanner: "UnifiedScanCapture",
  });
  const cameraTrack = getVideoTrack(stream);
  const caps = useMemo(
    () => summarizeCameraCapabilities(cameraTrack),
    [cameraTrack],
  );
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

  useEffect(() => {
    if (cameraTrack) void applyContinuousFocus(cameraTrack);
  }, [cameraTrack]);

  // Scanner closed: clear the session UI during render (no effect pass); the
  // effect below resets the non-React state (refs, debug store, aborts).
  const [wasActive, setWasActive] = useState(active);
  if (active !== wasActive) {
    setWasActive(active);
    if (!active) {
      setTorchOn(false);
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
      scanBlackBox().crumb("hydrate", { kind: lock.kind });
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
  return {
    cameraTrack,
    caps,
    cameraShellRef,
    inFlightRef,
    genRef,
    acceptRef,
    frameRef,
    aimStartedRef,
    sessionRef,
    adaptiveRef,
    burstRef,
    backoffUntilRef,
    fpsTimesRef,
    zoomRef,
    pinchRef,
    longPressRef,
    barcodeOverlayRef,
    barcodeSeenAtRef,
    lastCardAabbRef,
    lastCardCornersRef,
    onnxGenRef,
    subjectsRef,
    enginesReady,
    setEnginesReady,
    enginesReadyRef,
    sampling,
    setSampling,
    phase,
    setPhase,
    gateHint,
    setGateHint,
    identifyMiss,
    setIdentifyMiss,
    matches,
    setMatches,
    productMatches,
    setProductMatches,
    stable,
    setStable,
    stableProduct,
    setStableProduct,
    sessionLocks,
    setSessionLocks,
    hydrations,
    setHydrations,
    hydrateAbortRef,
    manualOpen,
    setManualOpen,
    reviewIndex,
    setReviewIndex,
    torchOn,
    setTorchOn,
    zoom,
    setZoom,
    barcodePaused,
    setBarcodePaused,
    panel,
    setPanel,
    quadNorm,
    setQuadNorm,
    secondaryQuadsNorm,
    setSecondaryQuadsNorm,
    debugEnabled,
    wasActive,
    setWasActive,
    recordSessionLock,
    queueHydration,
    t,
    locale,
    showCamera,
    videoRef,
    stream,
    live,
    tickSubject,
    promoteFocus,
    clearFocus,
    noteIdentify,
    noteOcr,
    noteBarcode,
    allowIdentifyTick,
    shelves,
  };
}
