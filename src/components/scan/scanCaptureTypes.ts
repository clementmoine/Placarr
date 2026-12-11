import type { ScanAddPrefill } from "./scanCaptureShared";

export type UnifiedScanCaptureProps = {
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
};

/** Les props, valeurs par défaut appliquées, telles que les hooks les lisent. */
export type ScanCaptureBase = Omit<UnifiedScanCaptureProps, "active"> & {
  active: boolean;
};
