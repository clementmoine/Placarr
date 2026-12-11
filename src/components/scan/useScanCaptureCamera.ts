"use client";
import { scanBlackBox } from "@/lib/client/scan/scanBlackBox";

/**
 * Unified live scanner — one MediaStream, always Auto (barcode + card).
 * Lens-minimal chrome: pinch/wheel zoom, no mode switch. Never auto-adds.
 */
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import {
  barcodeTickMs,
  detectBarcodeFromImage,
  detectBarcodeHitFromVideo,
  getBarcodeDetectorSource,
  isBarcodeDetectorSupported,
} from "@/lib/client/scan/barcodeFromVideo";
import { applyTorch, applyZoom } from "@/lib/client/scan/cameraControls";
import { grabCollectorBandBlob } from "@/lib/client/scan/grabCollectorBand";
import { hapticShort } from "@/lib/client/scan/haptics";
import { grabRectifiedSample } from "@/lib/client/scan/rectifyCardFace";
import {
  bootScanRuntime,
  getScanRuntime,
  isScanRuntimeReady,
} from "@/lib/client/scan/scanRuntime";
import { releaseInfer, tryAcquireInfer } from "@/lib/client/scan/scanBudget";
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
} from "@/lib/client/scan/qualityGates";
import { createAcceptState } from "@/lib/client/scan/scanAccept";
import {
  getScanDebugSnapshot,
  isScanDebugEnabled,
  patchScanDebug,
  setScanDebugEnabled,
} from "@/lib/client/scan/scanDebugStore";
import { scanOverlayHint } from "@/lib/client/scan/scanHints";
import {
  mapVideoRectToObjectCover,
  type ScanVisionRect,
} from "@/lib/client/scan/scanVisionOverlay";
import { cn } from "@/lib/shared/utils";

import {
  CardLiveMatch,
  ProductLiveMatch,
  SAMPLE_STABLE_MS,
  clearCardVisionOverlays,
  grabFinderBlob,
  grabVideoFrameBlob,
  sampleCardRoi,
} from "./scanCaptureShared";
import type { ScanCaptureBase } from "./scanCaptureTypes";
import type { useScanCaptureState } from "./useScanCaptureState";
import type { useScanCaptureSession } from "./useScanCaptureSession";
import type { useScanCaptureIdentify } from "./useScanCaptureIdentify";

/**
 * Contours de la carte : ~15 passages/s. Le cadre dessiné a son propre amorti ;
 * au-delà, on ne fait qu'allouer (pixels, tableaux de gris) et chauffer.
 */
const LIVE_VISION_MIN_INTERVAL_MS = 66;

type Ctx = ScanCaptureBase &
  ReturnType<typeof useScanCaptureState> &
  ReturnType<typeof useScanCaptureSession> &
  ReturnType<typeof useScanCaptureIdentify>;

/** Boucles d'échantillonnage, fichiers importés, torche, zoom, panneaux et appui long de débogage. */
export function useScanCaptureCamera(ctx: Ctx) {
  const {
    acceptRef,
    active,
    adaptiveRef,
    aimStartedRef,
    allowIdentifyTick,
    applyIdentifyResult,
    backoffUntilRef,
    barcodeOverlayRef,
    barcodePaused,
    barcodeSeenAtRef,
    burstRef,
    cameraClassName,
    cameraShellRef,
    cameraTrack,
    caps,
    enginesReadyRef,
    fpsTimesRef,
    frameRef,
    gateHint,
    genRef,
    handleBarcodeValue,
    hydrations,
    identifyBlob,
    identifyMiss,
    inFlightRef,
    lastCardAabbRef,
    lastCardCornersRef,
    live,
    locale,
    longPressRef,
    matches,
    noteBarcode,
    onnxGenRef,
    panel,
    phase,
    pinchRef,
    productMatches,
    reviewIndex,
    sessionLocks,
    setEnginesReady,
    setGateHint,
    setIdentifyMiss,
    setPanel,
    setPhase,
    setQuadNorm,
    setSampling,
    setStable,
    setStableProduct,
    setTorchOn,
    setZoom,
    showCamera,
    stable,
    t,
    torchOn,
    updateLiveVision,
    videoRef,
    zoomRef,
  } = ctx;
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
    [
      adaptiveRef,
      aimStartedRef,
      backoffUntilRef,
      burstRef,
      enginesReadyRef,
      frameRef,
      genRef,
      inFlightRef,
      lastCardAabbRef,
      lastCardCornersRef,
      setGateHint,
      setIdentifyMiss,
      setPhase,
      setSampling,
      allowIdentifyTick,
      identifyBlob,
      videoRef,
    ],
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
  }, [enginesReadyRef, setEnginesReady, active]);

  // Vision overlay — one classical pass per presented frame; skip if busy.
  useEffect(() => {
    if (!active || !live) return;
    const video = videoRef.current;
    const loop = startVideoFrameLoop(
      video,
      () => {
        const now = performance.now();
        fpsTimesRef.current.push(now);
        fpsTimesRef.current = fpsTimesRef.current.filter(
          (t0) => now - t0 < 1000,
        );
        patchScanDebug({ fps: fpsTimesRef.current.length });
        updateLiveVision();
      },
      { minIntervalMs: LIVE_VISION_MIN_INTERVAL_MS },
    );
    return () => loop.stop();
  }, [fpsTimesRef, active, live, updateLiveVision, videoRef]);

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
        schedule(barcodeTickMs(getBarcodeDetectorSource()));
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
      schedule(barcodeTickMs(getBarcodeDetectorSource()));
    };

    void tick();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [
    barcodeOverlayRef,
    barcodeSeenAtRef,
    genRef,
    inFlightRef,
    onnxGenRef,
    setIdentifyMiss,
    setQuadNorm,
    active,
    live,
    barcodePaused,
    handleBarcodeValue,
    noteBarcode,
    videoRef,
  ]);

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
  }, [
    adaptiveRef,
    barcodeSeenAtRef,
    genRef,
    inFlightRef,
    active,
    live,
    runCardSample,
    stable,
  ]);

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
    [
      acceptRef,
      frameRef,
      genRef,
      setPhase,
      setSampling,
      setStable,
      setStableProduct,
      applyIdentifyResult,
      locale,
      t,
    ],
  );

  /**
   * Une photo (mode photo, ou raccourci de la caméra en direct) : son
   * code-barres d'abord, par le même chemin qu'en direct ; sinon la carte ou
   * le produit qu'elle montre.
   */
  const identifyPhoto = useCallback(
    async (file: File) => {
      setSampling(true);
      scanBlackBox().crumb("photo", { bytes: file.size });
      const code = await detectBarcodeFromImage(file);
      if (code) {
        setSampling(false);
        handleBarcodeValue(code);
        return;
      }
      await identifyFile(file);
    },
    [handleBarcodeValue, identifyFile, setSampling],
  );

  const toggleTorch = useCallback(async () => {
    if (!cameraTrack) return;
    const next = !torchOn;
    const ok = await applyTorch(cameraTrack, next);
    if (ok && cameraTrack.readyState === "live") {
      setTorchOn(next);
      hapticShort();
    }
  }, [setTorchOn, cameraTrack, torchOn]);

  const zoomRange = resolveZoomRange(caps);

  const setZoomClamped = useCallback(
    async (value: number) => {
      const clamped = Math.min(zoomRange.max, Math.max(zoomRange.min, value));
      if (zoomRange.mode === "native") {
        if (!cameraTrack || !(await applyZoom(cameraTrack, clamped))) return;
        if (cameraTrack.readyState !== "live") return;
      }
      zoomRef.current = clamped;
      setZoom(clamped);
    },
    [
      setZoom,
      zoomRef,
      cameraTrack,
      zoomRange.max,
      zoomRange.min,
      zoomRange.mode,
    ],
  );

  // Pinch + wheel zoom (native track or CSS digital fallback).
  useEffect(() => {
    const el = cameraShellRef.current;
    if (!showCamera || !el) return;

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
  }, [
    cameraShellRef,
    pinchRef,
    zoomRef,
    setZoomClamped,
    showCamera,
    zoomRange.max,
    zoomRange.min,
    zoomRange.step,
  ]);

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
  }, [setPanel]);

  const openResults = useCallback(() => {
    if (hasCardMatches) setPanel("results");
  }, [setPanel, hasCardMatches]);

  const clearLongPress = useCallback(() => {
    if (longPressRef.current) {
      clearTimeout(longPressRef.current);
      longPressRef.current = null;
    }
  }, [longPressRef]);

  const startDebugLongPress = useCallback(() => {
    clearLongPress();
    longPressRef.current = setTimeout(() => {
      setScanDebugEnabled(!isScanDebugEnabled());
      hapticShort();
    }, 900);
  }, [longPressRef, clearLongPress]);

  const cameraShellClass = cn(
    "relative overflow-hidden bg-black touch-none transition-[flex-basis,min-height,max-height] duration-300 ease-out",
    cameraClassName,
    cameraCompact
      ? "shrink-0 basis-[28vh] min-h-[140px] max-h-[220px] cursor-pointer"
      : // Full remaining dialog height on open — no artificial 42vh floor that
        // left a dead band under the viewfinder before the first match.
        "flex-1 min-h-0 basis-auto",
  );
  return {
    runCardSample,
    enginesCheckedFor,
    setEnginesCheckedFor,
    identifyFile,
    identifyPhoto,
    toggleTorch,
    zoomRange,
    setZoomClamped,
    hasCardMatches,
    reviewOpen,
    resultsOpen,
    cameraCompact,
    reviewLock,
    reviewHydrated,
    matchesFp,
    panelFp,
    panelFpSeen,
    setPanelFpSeen,
    overlayHint,
    expandCamera,
    openResults,
    clearLongPress,
    startDebugLongPress,
    cameraShellClass,
  };
}
