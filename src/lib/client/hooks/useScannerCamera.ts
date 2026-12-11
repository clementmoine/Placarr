"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { toast } from "sonner";

import { useLocale } from "@/lib/client/providers/LocaleProvider";
import { startCameraStream } from "@/lib/client/scan/cameraStream";
import {
  markCameraUnavailable,
  useCameraAvailability,
} from "./useCameraAvailability";
import { createLog } from "@/lib/log";
import { usePageVisible } from "./usePageVisible";

export function useScannerCamera(
  active: boolean,
  {
    width,
    height,
    scanner,
  }: { width: number; height: number; scanner: string },
) {
  const { t } = useLocale();
  const { hasCamera } = useCameraAvailability();
  // Page en arrière-plan : la caméra est rendue (pistes arrêtées, vidéo
  // vidée) et relancée au retour, plutôt que de garder ses fils de décodage
  // vivants pour rien — iOS tue plus volontiers une page qui les garde.
  const pageVisible = usePageVisible();
  const showCamera = active && hasCamera && pageVisible;
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [wasShowing, setWasShowing] = useState(showCamera);
  if (showCamera !== wasShowing) {
    setWasShowing(showCamera);
    setStream(null);
  }

  const handleError = useEffectEvent((error: unknown) => {
    markCameraUnavailable();
    toast.error(t("scanner.error"));
    createLog(scanner).warn("camera", error);
  });

  useEffect(() => {
    const video = videoRef.current;
    if (!showCamera || !video) return;
    return startCameraStream(
      video,
      {
        audio: false,
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: width },
          height: { ideal: height },
        },
      },
      setStream,
      (error) => handleError(error),
    );
  }, [showCamera, width, height]);

  return { videoRef, showCamera, stream, live: showCamera && stream !== null };
}
