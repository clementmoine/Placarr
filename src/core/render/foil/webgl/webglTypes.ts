import type { FoilGravity } from "@/core/render/foil/clientMotion";
import type { FoilS3tcBinding } from "@/core/render/foil/types";

export type WebglFoilSurfaces = {
  artUrl: string;
  foilMaskUrl?: string | null;
  varnishMaskUrl?: string | null;
  secondVarnishMaskUrl?: string | null;
  /** Illustration, chrome and text stacked with the face. */
  frontUrl?: string | null;
  frameUrl?: string | null;
  inkUrl?: string | null;
  /** Client `_MiddleTex` when the print uses `_ShowMiddleTex`. */
  middleUrl?: string | null;
  /** FrameTex z=2 footer — composited onto ink (above Middle). */
  frameTopUrl?: string | null;
  /** Cost disc — composited onto ink at load (above Middle). */
  costRingUrl?: string | null;
  /** CostNumber gem — composited onto ink at load (above Middle). */
  badgeUrl?: string | null;
  holoMaskUrl?: string | null;
  /**
   * Catalogue Front DXT sidecar (`file` may be an absolute `/assets/…` URL).
   * Uploaded when S3TC is available; otherwise `frontUrl` WebP is used.
   */
  frontS3tc?: FoilS3tcBinding | null;
  hotFoilColor?: readonly [number, number, number, number] | null;
  secondHotFoilColor?: readonly [number, number, number, number] | null;
};

export type WebglFoilScrollMode = "time" | "tilt";

export type WebglFoilRenderer = {
  ready: Promise<void>;
  setTilt(x: number, y: number): void;
  /**
   * Rotation de la carte, ou de l'appareil qui la tient, autour de X et de Y :
   * degrés au sens de CSS. La scène du client dit quelle phase en tirer ; sans
   * loi attestée, sans effet.
   */
  setLeanDegrees(x: number, y: number): void;
  setScrollMode(mode: WebglFoilScrollMode): void;
  /**
   * Gravité lue par l'appareil, dans le repère de l'écran. La scène du client
   * en tire une orientation par paliers.
   */
  setDeviceGravity(gravity: FoilGravity): void;
  destroy(): void;
};
