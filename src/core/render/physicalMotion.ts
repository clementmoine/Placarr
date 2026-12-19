/**
 * Couche de mouvements des objets (ADR-048, couche 5) : balancement au repos
 * et rotation permise, partagés par tous les supports en 3D (boîtier, livre,
 * cartouche, disque). Les images défilent sur une seule horloge
 * (`core/render/foil/clock.ts`), que les rendus lisent par `subscribeFoilFrame`.
 *
 * Rotation contrainte (écart E6) : quand une face manque, on ne l'invente pas.
 * Le modèle garde sa 3D mais ne tourne pas vers ce qu'on ne sait pas montrer —
 * sans dos, pas de retournement ; sans tranche, il se retourne par l'autre
 * bord et ne présente jamais la tranche.
 */
import {
  SUPPORTS,
  type FaceKind,
} from "@/core/render/objectPresentation/supports";
import type { ObjectDescription } from "@/core/render/objectPresentation/describeObject";

/** Après une manipulation, délai avant que le balancement ne reprenne. */
export const IDLE_RESUME_MS = 2000;
/**
 * Pose au repos sur la fiche : face vers le spectateur, un quart de tranche à
 * gauche pour qu'on lise un objet plutôt qu'une couverture à plat.
 */
export const HERO_REST_YAW = 14;

/** Amplitudes du balancement (°) et flottement (part de la hauteur). */
const SWAY_YAW = 7;
const SWAY_PITCH = 3;
const SWAY_LIFT = 0.012;
/** Lissage, image par image, de l'amplitude : ni départ ni arrêt brusque. */
const SWAY_EASE = 0.05;
/** Sans dos : jusqu'où l'objet tourne, bien avant de montrer son revers. */
const NO_FLIP_REACH = 60;

/**
 * Amplitude du balancement à l'image suivante : elle tend vers 1 au repos,
 * vers 0 pendant qu'on manipule l'objet, sans à-coup. Partagée par tous les
 * objets 3D pour qu'ils vivent pareil sur la fiche et en vue agrandie.
 */
export function swayAmplitudeStep(amplitude: number, idle: boolean): number {
  return amplitude + ((idle ? 1 : 0) - amplitude) * SWAY_EASE;
}

/**
 * Décalages au repos à `t` secondes : un balancement et un flottement lents
 * autour de la pose de repos. Des sinus petits et désaccordés — la face reste
 * toujours le côté qu'on voit, et tout vaut zéro à `t = 0`.
 */
export function idleSway(t: number): {
  yaw: number;
  pitch: number;
  lift: number;
} {
  return {
    yaw: SWAY_YAW * Math.sin((t * 2 * Math.PI) / 6.5),
    pitch: SWAY_PITCH * Math.sin((t * 2 * Math.PI) / 9),
    lift: SWAY_LIFT * Math.sin((t * 2 * Math.PI) / 4.5),
  };
}

/**
 * L'objet est-il au repos ? Personne ne le tient, et la dernière manipulation
 * date de plus de {@link IDLE_RESUME_MS}. Lu par tous les objets 3D à chaque
 * image (refs de `usePhysicalRotation`).
 */
export function isRotationIdle(
  rotation: {
    dragPointerId: { current: number | null };
    lastInteractAt: { current: number };
  },
  now: number,
): boolean {
  return (
    rotation.dragPointerId.current === null &&
    now - rotation.lastInteractAt.current > IDLE_RESUME_MS
  );
}

/** Pas de temps maximal par image : un onglet masqué ne fait pas sauter l'objet. */
const MAX_FRAME_S = 0.064;

/**
 * Horloge du balancement d'un aperçu rendu en WebGL (cartouche, console) :
 * son propre temps, arrêté en pause et en mouvement réduit, borné par image.
 * En vue agrandie (`viewer`), l'amplitude part de zéro et suit le repos ;
 * en aperçu elle vaut 1. Rend le décalage déjà multiplié par l'amplitude.
 */
export function createIdleSwayClock(viewer: boolean, start: number) {
  let previewTime = 0;
  let amplitude = viewer ? 0 : 1;
  let lastFrame = start;
  return (
    now: number,
    state: { idle: boolean; paused: boolean; reducedMotion: boolean },
  ): { yaw: number; pitch: number; lift: number } => {
    if (viewer) amplitude = swayAmplitudeStep(amplitude, state.idle);
    if (!state.paused && !state.reducedMotion) {
      previewTime += Math.min((now - lastFrame) / 1000, MAX_FRAME_S);
    }
    lastFrame = now;
    const sway = idleSway(state.reducedMotion ? 0 : previewTime);
    return {
      yaw: sway.yaw * amplitude,
      pitch: sway.pitch * amplitude,
      lift: sway.lift * amplitude,
    };
  };
}

/** Le dos fait-il face au spectateur ? */
export function showsBack(yaw: number): boolean {
  return Math.cos((yaw * Math.PI) / 180) < -1e-9;
}

/**
 * La tranche (flanc gauche du modèle, `rotateY(-90deg)`) se tourne-t-elle
 * vers le spectateur ? Elle se voit dès que le sinus de l'angle est positif.
 */
export function showsSpineSide(yaw: number): boolean {
  return Math.sin((yaw * Math.PI) / 180) > 1e-9;
}

/**
 * Angles permis (degrés, non bornés comme l'angle du modèle) ; `null` =
 * rotation libre.
 */
export type TurnLimits = {
  /** Le modèle peut-il présenter son dos ? */
  flip: boolean;
  minYaw: number;
  maxYaw: number;
} | null;

/** Limites de rotation selon les faces qu'on sait montrer. */
export function turnLimits(known: {
  back: boolean;
  spine: boolean;
}): TurnLimits {
  if (known.back && known.spine) return null;
  if (!known.back)
    return {
      flip: false,
      minYaw: -NO_FLIP_REACH,
      maxYaw: known.spine ? NO_FLIP_REACH : 0,
    };
  // Avec un dos mais sans tranche : demi-tour par le bord opposé à la tranche.
  return { flip: true, minYaw: -180, maxYaw: 0 };
}

/** Une face déclarée par le support est-elle montrable (image ou dessin) ? */
function faceKnown(description: ObjectDescription, face: FaceKind): boolean {
  const declared = SUPPORTS[description.support].faces[face];
  if (!declared) return true;
  const described = description.faces[face];
  return Boolean(described?.url) || declared !== "absent";
}

/** Limites de rotation d'un objet décrit. */
export function describedTurnLimits(
  description: ObjectDescription,
): TurnLimits {
  // Un support dessiné tout entier (console nue) : le modèle est l'objet,
  // toutes ses faces existent.
  if (SUPPORTS[description.support].faces.front === "drawn") return null;
  return turnLimits({
    back: faceKnown(description, "back"),
    spine: faceKnown(description, "spine"),
  });
}

/** Pose de repos dans les limites : le quart de tour côté bord ouvrant sans tranche. */
export function restYaw(limits: TurnLimits): number {
  return constrainYaw(
    limits && limits.maxYaw < HERO_REST_YAW ? -HERO_REST_YAW : HERO_REST_YAW,
    limits,
  );
}

export function constrainYaw(yaw: number, limits: TurnLimits): number {
  if (!limits) return yaw;
  return Math.max(limits.minYaw, Math.min(limits.maxYaw, yaw));
}

/**
 * Tourner vers la face ou le dos dans des limites : la face est à 0°, le dos
 * au demi-tour permis ; sans dos, l'objet revient de face.
 */
export function limitedTurn(
  _yaw: number,
  side: "face" | "back",
  limits: NonNullable<TurnLimits>,
): number {
  if (side === "back" && limits.flip) return limits.minYaw <= -180 ? -180 : 180;
  return 0;
}
