"use client";

import { useEffect, useRef, useState } from "react";
import { Scan } from "lucide-react";
import { toast } from "sonner";

import {
  BarcodeScannerView,
  type BarcodeScannerResult,
  SCANNER_CLOSE_DELAY_MS,
} from "@/components/BarcodeScannerView";
import { ManualBarcodeEntry } from "@/components/ManualBarcodeEntry";
import { useLocale } from "@/lib/client/providers/LocaleProvider";
import { cn } from "@/lib/shared/utils";
import { useCameraAvailability } from "@/lib/client/hooks/useCameraAvailability";
import { ScannerViewfinder } from "@/components/ScannerViewfinder";

export function BarcodeScanCapture({
  active = true,
  shelfType,
  disabled = false,
  onBarcode,
  cameraClassName,
}: {
  active?: boolean;
  shelfType?: string | null;
  disabled?: boolean;
  onBarcode: (barcode: string) => void;
  cameraClassName?: string;
}) {
  const { t } = useLocale();
  const { isCameraUnavailable, isCheckingCamera } = useCameraAvailability();
  const [manualBarcode, setManualBarcode] = useState("");
  const [renderCamera, setRenderCamera] = useState(false);
  const [cameraPaused, setCameraPaused] = useState(false);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showCamera = active && !isCameraUnavailable && !isCheckingCamera;

  // Les bascules synchrones (montage caméra / pause) sont ajustées pendant le
  // render ; seul le démontage différé (timer) reste dans l'effect.
  const [prevShowCamera, setPrevShowCamera] = useState(showCamera);
  if (prevShowCamera !== showCamera) {
    setPrevShowCamera(showCamera);
    if (showCamera) {
      setRenderCamera(true);
      setCameraPaused(false);
    } else if (renderCamera) {
      setCameraPaused(true);
    }
  }

  useEffect(() => {
    if (showCamera || !renderCamera) return;

    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
    }
    closeTimerRef.current = setTimeout(() => {
      setRenderCamera(false);
      setCameraPaused(false);
    }, SCANNER_CLOSE_DELAY_MS);

    return () => {
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
      }
    };
  }, [showCamera, renderCamera]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  const handleScan = (detectedCodes: BarcodeScannerResult) => {
    const barcode = detectedCodes?.[0]?.rawValue;
    if (!barcode || disabled) return;
    toast.success(t("scanner.scannedSuccessfully"));
    onBarcode(barcode);
  };

  const handleManualSubmit = (barcode: string) => {
    setManualBarcode("");
    onBarcode(barcode);
  };

  return (
    <>
      <div className="flex flex-col gap-3">
        {renderCamera ? (
          <div
            className={cn(
              "relative overflow-hidden rounded-2xl bg-zinc-950 border border-border/60",
              cameraClassName ?? "aspect-square max-h-[220px] sm:max-h-[260px]",
            )}
          >
            <BarcodeScannerView
              onScan={handleScan}
              onError={() => toast.error(t("scanner.error"))}
              paused={cameraPaused || !showCamera}
            />
            <ScannerViewfinder />
          </div>
        ) : (
          <p className="text-xs text-muted-foreground flex items-center gap-1.5">
            <Scan className="size-3.5 shrink-0" />
            {isCheckingCamera
              ? t("common.loading")
              : t("scanner.manualBarcodeHelp")}
          </p>
        )}

        <ManualBarcodeEntry
          value={manualBarcode}
          onValueChange={setManualBarcode}
          onSubmit={handleManualSubmit}
          disabled={disabled}
          shelfType={shelfType}
        />
      </div>
    </>
  );
}
