import { toast } from "sonner";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale } from "@/lib/client/providers/LocaleProvider";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ManualBarcodeEntry } from "@/components/ManualBarcodeEntry";
import { useCameraAvailability } from "@/lib/client/hooks/useCameraAvailability";

import { Barcode, Scan } from "lucide-react";
import {
  BarcodeScannerView,
  type BarcodeScannerResult,
  isBenignScannerMediaError,
  SCANNER_CLOSE_DELAY_MS,
} from "@/components/BarcodeScannerView";
import { createLog } from "@/lib/log";
import { ScannerViewfinder } from "@/components/ScannerViewfinder";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

interface BarcodeScannerProps {
  className?: string;
  onScan: (barcode: string) => void;
  onStop?: () => void;
}

export function ScannerButton({
  className,
  onScan,
  onStop,
}: BarcodeScannerProps) {
  const { t } = useLocale();
  const { isCameraUnavailable, isCheckingCamera } = useCameraAvailability();
  const [isActive, setActive] = useState(false);
  const [scannerPaused, setScannerPaused] = useState(false);
  const [manualBarcode, setManualBarcode] = useState("");
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  const closeScanner = useCallback((afterClose?: () => void) => {
    setScannerPaused(true);
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
    }
    closeTimerRef.current = setTimeout(() => {
      setActive(false);
      setScannerPaused(false);
      setManualBarcode("");
      afterClose?.();
    }, SCANNER_CLOSE_DELAY_MS);
  }, []);

  const handleStart = useCallback(() => {
    setScannerPaused(false);
    setActive(true);
  }, []);

  const handleScan = (detectedCodes: BarcodeScannerResult) => {
    const barcode = detectedCodes[0].rawValue;
    closeScanner(() => onScan(barcode));
  };

  const handleStop = useCallback(() => {
    closeScanner(onStop);
  }, [closeScanner, onStop]);

  const handleManualBarcodeSubmit = useCallback(
    (barcode: string) => {
      closeScanner(() => onScan(barcode));
    },
    [closeScanner, onScan],
  );

  const handleError = useCallback(
    (error: unknown) => {
      if (isBenignScannerMediaError(error)) {
        return;
      }
      rawLog.info("Something went wrong while scanning", error);
      toast.error(t("scanner.error"));
    },
    [t],
  );

  if (isCameraUnavailable || isCheckingCamera) return null;

  return (
    <div className={className}>
      <Dialog
        open={isActive}
        onOpenChange={(open) => {
          if (!open) handleStop();
        }}
      >
        <DialogContent className="flex flex-col p-0 overflow-hidden bg-background text-foreground gap-0 max-h-[90vh] w-[95vw] sm:max-w-md rounded-2xl border border-border dark:border-zinc-800 shadow-2xl">
          <DialogHeader className="p-5 border-b shrink-0 flex flex-col gap-1">
            <DialogTitle className="text-lg font-bold flex items-center gap-2 text-foreground">
              <Scan className="size-5 text-primary" />
              {t("scanner.title")}
            </DialogTitle>
            <DialogDescription className="text-muted-foreground text-xs leading-relaxed">
              {t("scanner.description")}
            </DialogDescription>
          </DialogHeader>

          <div className="relative overflow-hidden aspect-square bg-zinc-950">
            <BarcodeScannerView
              onScan={handleScan}
              onError={handleError}
              paused={scannerPaused}
            />

            <ScannerViewfinder />
          </div>

          <div className="border-t border-border/60 p-4">
            <ManualBarcodeEntry
              value={manualBarcode}
              onValueChange={setManualBarcode}
              onSubmit={handleManualBarcodeSubmit}
            />
          </div>
        </DialogContent>
      </Dialog>

      <Button
        variant="ghost"
        type="button"
        onClick={handleStart}
        className="items-center justify-center p-0 size-7"
      >
        <Scan className="size-4" />
        <Barcode className="absolute size-2" />
      </Button>
    </div>
  );
}
