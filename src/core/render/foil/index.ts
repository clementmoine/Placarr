export type { FoilBackendPreference, FoilMaterial } from "./types";

export { getFoilCapabilities, type FoilCapabilities } from "./capabilities";
export {
  acquireFoilSlot,
  hasFoilSlot,
  releaseFoilSlot,
  clearFoilPool,
  setFoilPoolMax,
  subscribeFoilPool,
} from "./pool";

export {
  applyHouseFoilFallback,
  cssFinishResolveKey,
  getEffectPack,
  resolveDefaultCardBack,
  resolveSharedCardBackSkeleton,
  selectFoilBackend,
} from "./backend";
export { foilRenderScale } from "./capabilities";
export { subscribeFoilFrame } from "./clock";
export {
  IDLE_RELEASE_MS,
  blendGlare,
  blendLean,
  idleLeanFromSeconds,
  idlePointerFromSeconds,
} from "./idleLean";

export {
  FOIL_MAX_TILT_DEG,
  foilLeanAmplitude,
  foilScrollModeForInteraction,
  liveWebglTiltFromLight,
} from "./leanPolicy";
