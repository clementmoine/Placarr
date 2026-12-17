/**
 * Foil lean / scroll interaction policy — shared by WebGL + CSS backends.
 *
 * Material traits (dual-frag sibling, client tilt law) decide the clock mode.
 * Pack ids stay out of this file.
 */

/**
 * Inclinaison de la carte quand le pointeur est au bord, en degrés : rotation
 * CSS de la carte et pose que reçoivent les shaders (`cardFrame`).
 *
 * Choix d'interaction de l'app, attesté par aucun client, déclaré ici et
 * nulle part ailleurs. Le balancement au repos (`idleLean.ts`) en est un
 * autre, exprimé en fraction de celui-ci.
 */
export const FOIL_MAX_TILT_DEG = 18;

/**
 * Position du pointeur (0..100, 50 au centre) → `setTilt` XY, de -1 à 1 : x
 * vers la droite, y vers le bas. Le renderer en tire la pose de la carte, une
 * inclinaison de {@link FOIL_MAX_TILT_DEG} au bord.
 */
export function tiltFromLight(
  lightX: number,
  lightY: number,
): readonly [number, number] {
  return [(lightX - 50) / 50, (lightY - 50) / 50];
}

/**
 * Which WebGL scroll clock to run while the card is idle vs pointer-driven.
 *
 * Single-frag Live HoloFoil bakes `_Time` motif scroll **and** light/view
 * response in one program. Flipping to `"tilt"` on hover used to unsubscribe
 * the shared clock — `_Time` froze and the foil looked "posed" under the
 * cursor while Live keeps shimmering. Dual-frag sheets alone ship a sibling
 * (`fragmentTime` / tilt); only then may hover swap programs.
 *
 * Et seulement si la scène dit quelle phase le client tire de l'inclinaison :
 * sans elle, la carte garde l'horloge, comme le client sans gyroscope.
 */
export function foilScrollModeForInteraction(opts: {
  isDriven: boolean;
  /** A separate tilt fragment, and a known law for its phase. */
  followsTilt: boolean;
  prefersReducedMotion?: boolean;
}): "time" | "tilt" {
  if (opts.prefersReducedMotion && !opts.isDriven) return "tilt";
  if (opts.followsTilt && opts.isDriven) return "tilt";
  return "time";
}
