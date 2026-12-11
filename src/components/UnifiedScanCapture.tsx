"use client";

/**
 * Unified live scanner — one MediaStream, always Auto (barcode + card).
 * Lens-minimal chrome: pinch/wheel zoom, no mode switch. Never auto-adds.
 */
import {
  Bug,
  Flashlight,
  FlashlightOff,
  ImageIcon,
  Plus,
  X,
} from "lucide-react";

import { ScanOverlay } from "@/components/scan/ScanOverlay";
import { ScanSessionMiniCard } from "@/components/scan/ScanSessionMiniCard";
import { ManualUnrecognizedSheet } from "@/components/scan/ManualUnrecognizedSheet";
import { ScanPhotoMode } from "@/components/scan/ScanPhotoMode";
import { useScanBlackBox } from "@/components/scan/useScanBlackBox";
import { hapticShort } from "@/lib/client/scan/haptics";
import { pickSubjectAtNorm } from "@/lib/client/scan/subjectFocus";
import {
  isScanDebugEnabled,
  setScanDebugEnabled,
} from "@/lib/client/scan/scanDebugStore";
import { cn } from "@/lib/shared/utils";
import type {
  ScanCaptureBase,
  UnifiedScanCaptureProps,
} from "@/components/scan/scanCaptureTypes";
import { useScanCaptureState } from "@/components/scan/useScanCaptureState";
import { useScanCaptureSession } from "@/components/scan/useScanCaptureSession";
import { useScanCaptureIdentify } from "@/components/scan/useScanCaptureIdentify";
import { useScanCaptureCamera } from "@/components/scan/useScanCaptureCamera";

export type { ScanAddPrefill } from "@/components/scan/scanCaptureShared";

/**
 * Capture de scan unifiée : code-barres, carte ou produit, une session de
 * plusieurs objets puis leur revue.
 *
 * La logique vit dans `scan/`, en quatre hooks appelés dans l'ordre (état,
 * session, identification, caméra) : chacun lit les props et ce que les
 * précédents ont rendu. Ce fichier garde l'affichage.
 */
export function UnifiedScanCapture({
  active = true,
  preferredShelfId,
  pathname,
  onCommitAdd,
  onOpenOwned,
  onClose,
  cameraClassName,
}: UnifiedScanCaptureProps) {
  const props: ScanCaptureBase = {
    active,
    preferredShelfId,
    pathname,
    onCommitAdd,
    onOpenOwned,
    onClose,
    cameraClassName,
  };
  const c1 = { ...props, ...useScanCaptureState(props) };
  const c2 = { ...c1, ...useScanCaptureSession(c1) };
  const c3 = { ...c2, ...useScanCaptureIdentify(c2) };
  const c4 = { ...c3, ...useScanCaptureCamera(c3) };
  const {
    cameraCompact,
    cameraShellClass,
    cameraShellRef,
    caps,
    clearLongPress,
    commitCardToSession,
    commitProductToSession,
    confirmManualLock,
    consumeReviewHead,
    debugEnabled,
    enginesReady,
    exitReviewToHunt,
    expandCamera,
    finishBatch,
    handleReviewAdd,
    handleReviewCompleteOwned,
    handleReviewOpenOwned,
    handleReviewReceiveAwaited,
    hasCardMatches,
    hydrations,
    identifyPhoto,
    lastCardAabbRef,
    lastCardCornersRef,
    live,
    manualOpen,
    matches,
    openResults,
    overlayHint,
    panel,
    phase,
    productMatches,
    promoteFocus,
    quadNorm,
    resultsOpen,
    reviewHydrated,
    reviewIndex,
    reviewLock,
    reviewOpen,
    runCardSample,
    sampling,
    secondaryQuadsNorm,
    sessionLocks,
    setHydrations,
    setManualOpen,
    setQuadNorm,
    setReviewIndex,
    showCamera,
    stable,
    stableProduct,
    startDebugLongPress,
    subjectsRef,
    t,
    toggleTorch,
    torchOn,
    undoSessionLock,
    videoRef,
    zoom,
    zoomRange,
  } = c4;

  useScanBlackBox({ active, live, enginesReady, videoRef });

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
          {(!live || !enginesReady) && (
            <div
              className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-black/80 px-6 text-center"
              role="status"
              aria-live="polite"
              data-preparing={live && !enginesReady ? "engines" : "camera"}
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
                {!live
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
                      if (file) void identifyPhoto(file);
                    }}
                  />
                </label>
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        // Pas de caméra en direct : l'écran se recentre sur une photo.
        <ScanPhotoMode
          busy={sampling}
          onPhoto={(file) => void identifyPhoto(file)}
          onManual={() => setManualOpen(true)}
        />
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
