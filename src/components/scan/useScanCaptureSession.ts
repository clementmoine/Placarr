"use client";
import { scanBlackBox } from "@/lib/client/scan/scanBlackBox";

/**
 * Unified live scanner — one MediaStream, always Auto (barcode + card).
 * Lens-minimal chrome: pinch/wheel zoom, no mode switch. Never auto-adds.
 */
import { useCallback } from "react";
import { toast } from "sonner";

import { type ManualUnrecognizedPayload } from "./ManualUnrecognizedSheet";
import { saveItem } from "@/lib/api/items";
import { prefillFromHydrated } from "@/lib/client/scan/hydrateScanLock";
import { itemPath } from "@/lib/routing/slugs";
import { hapticShort } from "@/lib/client/scan/haptics";
import { createAcceptState } from "@/lib/client/scan/scanAccept";
import { patchScanDebug } from "@/lib/client/scan/scanDebugStore";

import { rawLog } from "./scanCaptureShared";
import type { ScanCaptureBase } from "./scanCaptureTypes";
import type { useScanCaptureState } from "./useScanCaptureState";

type Ctx = ScanCaptureBase & ReturnType<typeof useScanCaptureState>;

/** Code-barres lu, ajout à la session, revue des objets reconnus (ajouter, ouvrir, compléter, recevoir). */
export function useScanCaptureSession(ctx: Ctx) {
  const {
    acceptRef,
    hydrateAbortRef,
    hydrations,
    matches,
    onCommitAdd,
    onOpenOwned,
    productMatches,
    recordSessionLock,
    reviewIndex,
    sessionLocks,
    sessionRef,
    setBarcodePaused,
    setHydrations,
    setIdentifyMiss,
    setManualOpen,
    setMatches,
    setPanel,
    setPhase,
    setProductMatches,
    setReviewIndex,
    setSessionLocks,
    setStable,
    setStableProduct,
    t,
  } = ctx;
  const handleBarcodeValue = useCallback(
    (raw: string) => {
      if (sessionRef.current.isCoolingDown("barcode", raw)) return;
      scanBlackBox().crumb("barcode", { value: raw });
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
    [sessionRef, setBarcodePaused, setPhase, recordSessionLock],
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
    [
      acceptRef,
      setIdentifyMiss,
      setMatches,
      setPanel,
      setPhase,
      setProductMatches,
      setStable,
      setStableProduct,
      matches,
      recordSessionLock,
      t,
    ],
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
    [
      acceptRef,
      setIdentifyMiss,
      setMatches,
      setPanel,
      setPhase,
      setProductMatches,
      setStable,
      setStableProduct,
      productMatches,
      recordSessionLock,
      t,
    ],
  );

  const undoSessionLock = useCallback(
    (id: string) => {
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
    },
    [
      hydrateAbortRef,
      sessionRef,
      setHydrations,
      setPanel,
      setPhase,
      setReviewIndex,
      setSessionLocks,
    ],
  );

  const finishBatch = useCallback(() => {
    if (!sessionRef.current.count()) return;
    setReviewIndex(0);
    setPanel("review");
    setManualOpen(false);
    setMatches([]);
    setProductMatches([]);
    setStable(null);
    setStableProduct(null);
  }, [
    sessionRef,
    setManualOpen,
    setMatches,
    setPanel,
    setProductMatches,
    setReviewIndex,
    setStable,
    setStableProduct,
  ]);

  const exitReviewToHunt = useCallback(() => {
    setPanel("camera");
    setPhase("looking");
  }, [setPanel, setPhase]);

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
    [
      setBarcodePaused,
      setIdentifyMiss,
      setManualOpen,
      setPanel,
      setPhase,
      recordSessionLock,
      t,
    ],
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
  }, [
    hydrateAbortRef,
    sessionRef,
    setHydrations,
    setPanel,
    setPhase,
    setReviewIndex,
    setSessionLocks,
    reviewIndex,
    sessionLocks,
  ]);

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
      rawLog.error(error);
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
      rawLog.error(error);
      toast.error(t("scanner.receiveFailed"));
    }
  }, [consumeReviewHead, hydrations, reviewIndex, sessionLocks, t]);
  return {
    handleBarcodeValue,
    commitCardToSession,
    commitProductToSession,
    undoSessionLock,
    finishBatch,
    exitReviewToHunt,
    confirmManualLock,
    consumeReviewHead,
    handleReviewAdd,
    handleReviewOpenOwned,
    handleReviewCompleteOwned,
    handleReviewReceiveAwaited,
  };
}
