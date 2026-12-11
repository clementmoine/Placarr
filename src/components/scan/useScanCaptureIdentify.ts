"use client";
import { scanBlackBox } from "@/lib/client/scan/scanBlackBox";

/**
 * Unified live scanner — one MediaStream, always Auto (barcode + card).
 * Lens-minimal chrome: pinch/wheel zoom, no mode switch. Never auto-adds.
 */
import { useCallback } from "react";
import { toast } from "sonner";

import {
  identifyCardBlobClient,
  recognizeCollectorBandClient,
} from "@/lib/client/scan/clientIdentify";
import {
  alignedFrameWeight,
  createAcceptState,
  observeWinner,
  pickAlignedWinner,
} from "@/lib/client/scan/scanAccept";
import { patchScanDebug } from "@/lib/client/scan/scanDebugStore";
import { artKeyOf, distanceToScore } from "./scanCaptureMath";

import {
  IdentifySample,
  CardLiveMatch,
  ProductLiveMatch,
  publishOcrVision,
  clearCardVisionOverlays,
} from "./scanCaptureShared";
import type { ScanCaptureBase } from "./scanCaptureTypes";
import type { useScanCaptureState } from "./useScanCaptureState";
import type { useScanCaptureSession } from "./useScanCaptureSession";

type Ctx = ScanCaptureBase &
  ReturnType<typeof useScanCaptureState> &
  ReturnType<typeof useScanCaptureSession>;

/** Identification d'une carte ou d'un produit : envoi de l'image, application du résultat, calques de vision en direct. */
export function useScanCaptureIdentify(ctx: Ctx) {
  const {
    acceptRef,
    adaptiveRef,
    aimStartedRef,
    backoffUntilRef,
    barcodeOverlayRef,
    barcodeSeenAtRef,
    clearFocus,
    genRef,
    lastCardAabbRef,
    lastCardCornersRef,
    locale,
    noteIdentify,
    noteOcr,
    recordSessionLock,
    sessionRef,
    setIdentifyMiss,
    setMatches,
    setPanel,
    setPhase,
    setProductMatches,
    setQuadNorm,
    setSecondaryQuadsNorm,
    setStable,
    setStableProduct,
    subjectsRef,
    t,
    tickSubject,
    videoRef,
  } = ctx;
  const applyIdentifyResult = useCallback(
    (
      next: CardLiveMatch[],
      products: ProductLiveMatch[],
      confidence: "sure" | "doubt" | "miss",
      kind: "card" | "product" | "doubt" | "miss",
      frame: number,
    ) => {
      scanBlackBox().crumb("result", {
        kind,
        confidence,
        cards: next.length,
        products: products.length,
      });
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
    [
      acceptRef,
      aimStartedRef,
      sessionRef,
      setIdentifyMiss,
      setMatches,
      setPanel,
      setPhase,
      setProductMatches,
      setStable,
      setStableProduct,
      clearFocus,
      recordSessionLock,
    ],
  );

  const identifyBlob = useCallback(
    async (sample: IdentifySample, generation: number, frame: number) => {
      const started = performance.now();
      const { face: blob, band, bandHalfTurn } = sample;
      scanBlackBox().crumb("identify", { frame, bytes: blob.size });

      // OCR stage: native-res collector band (same frame as the face). Its
      // text feeds client identify *and* the server fallback.
      const ocr = await recognizeCollectorBandClient(blob, band, bandHalfTurn);
      const ocrDone = performance.now();
      scanBlackBox().crumb("ocr-done", { ms: Math.round(ocrDone - started) });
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
    [
      adaptiveRef,
      backoffUntilRef,
      barcodeOverlayRef,
      genRef,
      lastCardAabbRef,
      setPhase,
      applyIdentifyResult,
      locale,
      noteIdentify,
      noteOcr,
      t,
      videoRef,
    ],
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
  }, [
    barcodeOverlayRef,
    barcodeSeenAtRef,
    lastCardAabbRef,
    lastCardCornersRef,
    setQuadNorm,
    setSecondaryQuadsNorm,
    subjectsRef,
    tickSubject,
    videoRef,
  ]);
  return {
    applyIdentifyResult,
    identifyBlob,
    updateLiveVision,
  };
}
