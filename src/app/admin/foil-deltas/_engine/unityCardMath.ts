/**
 * Scène d'une carte Unity, en mathématiques pures (spike « écarts clients
 * Unity », docs/backlog/2026-12-16-foil-ecarts-clients-unity.md).
 *
 * Un client Unity dessine une carte comme n'importe quel mesh : des UV de
 * mesh, une matrice objet → monde, une caméra fixe, des uniformes posés par le
 * matériau puis par un `MaterialPropertyBlock`, et quelques globaux posés par
 * script. Ce module décrit ces entrées sous forme de données (`UnityCardScene`)
 * et en tire ce qu'un fragment extrait attend. Il ne connaît ni jeu ni finish.
 */

import type { FoilTiltPhaseLaw } from "@/core/render/foil/clientMotion";
import {
  tiltedBasis,
  type CardBasis,
  type Vec3,
} from "@/core/render/foil/cardPose";

export type { Vec3 };

export type UnityUvRect = { u0: number; v0: number; u1: number; v1: number };

/** Base monde de la face : tangente (u), bitangente (v), normale. */
export type UnityCardBasis = CardBasis;

/** Un global de shader posé par script, et la loi qui le fait vivre. */
export type UnityGlobalDriver = {
  name: string;
  /** Temps cumulé `Σ dt × speed`, replié sur `wrap` secondes. */
  kind: "accumulatedTime";
  speed: number;
  wrap: number;
};

export type UnityCardScene = {
  /**
   * Rectangle des UV du mesh sur sa texture carrée. `null` : le mesh couvre
   * 0..1. Les fragments calculent leurs motifs dans ces UV, pas dans 0..1.
   */
  uvRect: UnityUvRect | null;
  /** Largeur / hauteur de la face. */
  aspect: number;
  /**
   * Hauteur de la face en unités d'objet du mesh. Le monde du banc a cette
   * unité : des fragments ajoutent un axe unitaire à la position de la caméra
   * en espace objet. 1 quand la taille du mesh n'est pas lue.
   */
  faceHeight: number;
  /** Pose au repos, en axes monde. */
  rest: UnityCardBasis;
  /** Sens de la face en espace objet, quand la scène extraite le donne. */
  face?: UnityCardBasis;
  /** Phase que le client tire de la rotation de la carte. */
  tiltPhaseLaw?: FoilTiltPhaseLaw | null;
  /** Distance de la caméra, le long de la normale au repos, en unités d'objet. */
  cameraDistance: number;
  /**
   * Décalage du centre de la carte par rapport à l'axe optique, en unités
   * d'objet (vers la droite, vers le haut).
   */
  cameraOffset: readonly [number, number];
  /** Angle au bord du pointeur : la carte pivote, la lumière et la caméra non. */
  maxTiltDeg: number;
  /** Valeurs que le client pose par bloc de propriétés, par-dessus la fiche. */
  propertyBlock: {
    floats: Readonly<Record<string, number>>;
    vectors: Readonly<Record<string, readonly number[]>>;
  };
  globals: readonly UnityGlobalDriver[];
};

const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/**
 * Pointeur (±1 au bord, y vers le haut) → base monde de la carte inclinée.
 *
 * Le déport est borné en norme, comme un glisser borné en rayon. Le côté sous
 * le pointeur recule.
 */
export function cardBasisFromPointer(
  rest: UnityCardBasis,
  maxTiltDeg: number,
  x: number,
  y: number,
): UnityCardBasis {
  const radius = Math.hypot(x, y);
  const k = radius > 1 ? 1 / radius : 1;
  const reach = Math.tan((maxTiltDeg * Math.PI) / 180);
  return tiltedBasis(rest, x * k * reach, y * k * reach);
}

/** Position monde de la caméra : fixe, sur la normale au repos. */
export function cameraPosition(scene: UnityCardScene): Vec3 {
  return add(
    scale(scene.rest.normal, scene.cameraDistance),
    add(
      scale(scene.rest.tangent, -scene.cameraOffset[0]),
      scale(scene.rest.bitangent, -scene.cameraOffset[1]),
    ),
  );
}

/** Angles CSS (degrés) qui donnent à l'élément la même pose que le shader. */
export function cssAnglesFromPointer(
  maxTiltDeg: number,
  x: number,
  y: number,
): { rotateXDeg: number; rotateYDeg: number } {
  const radius = Math.hypot(x, y);
  const k = radius > 1 ? 1 / radius : 1;
  const reach = Math.tan((maxTiltDeg * Math.PI) / 180);
  const deg = (v: number) => (Math.atan(v * k * reach) * 180) / Math.PI;
  return { rotateXDeg: deg(y), rotateYDeg: deg(x) };
}

/** Temps cumulé d'un global, replié sur sa période. */
export function advanceGlobal(
  driver: UnityGlobalDriver,
  previous: number,
  deltaSeconds: number,
): number {
  const next = previous + Math.max(0, deltaSeconds) * driver.speed;
  return driver.wrap > 0 ? next % driver.wrap : next;
}

/** Uniformes déclarés par un fragment : nom → type GLSL. */
export function declaredUniforms(fragmentSource: string): Map<string, string> {
  const out = new Map<string, string>();
  const pattern = /uniform\s+(?:(?:lowp|mediump|highp)\s+)?(\w+)\s+(\w+)/g;
  for (const match of fragmentSource.matchAll(pattern)) {
    out.set(match[2]!, match[1]!);
  }
  return out;
}
