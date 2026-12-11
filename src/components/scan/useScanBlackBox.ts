"use client";

import { useEffect, type RefObject } from "react";

import { scanBlackBox } from "@/lib/client/scan/scanBlackBox";

/**
 * Tient la boîte noire de la session de scan : ouverte avec l'écran, fermée
 * proprement quand il se ferme ou que la page est quittée (une page tuée par
 * iOS ne ferme rien, c'est ce qui la trahit au chargement suivant). Note la
 * caméra active et les modèles prêts.
 */
export function useScanBlackBox({
  active,
  live,
  enginesReady,
  videoRef,
}: {
  active: boolean;
  live: boolean;
  enginesReady: boolean;
  videoRef: RefObject<HTMLVideoElement | null>;
}) {
  useEffect(() => {
    if (!active) return;
    const box = scanBlackBox();
    box.open();
    const onPageHide = () => box.close();
    // Un rapport dit ainsi si la page est morte en plein scan ou après qu'on
    // a changé d'app (iOS tue plus volontiers une page en arrière-plan).
    const onVisibility = () =>
      box.crumb(document.visibilityState === "hidden" ? "hidden" : "visible");
    window.addEventListener("pagehide", onPageHide);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      document.removeEventListener("visibilitychange", onVisibility);
      box.close();
    };
  }, [active]);

  useEffect(() => {
    if (!active) return;
    const video = videoRef.current;
    scanBlackBox().crumb(live ? "camera-live" : "camera-off", {
      width: video?.videoWidth ?? 0,
      height: video?.videoHeight ?? 0,
    });
  }, [active, live, videoRef]);

  useEffect(() => {
    if (active && enginesReady) scanBlackBox().crumb("engines-ready");
  }, [active, enginesReady]);
}
