/**
 * Ce qu'un client foil fait du mouvement de l'appareil : la phase de défilement
 * qu'il tire de la rotation, et l'orientation par paliers qu'il tire de la
 * gravité. Les nombres viennent de la scène du pack (`scene.json`) ; ce module
 * n'en porte aucun.
 */

/** `phase = rest + angle × perRadian`, par axe, lissée sur `smoothTime`. */
export type FoilTiltPhaseLaw = {
  /** Phase quand la carte n'a pas tourné : autour de Y, puis de X. */
  rest: readonly [number, number];
  perRadian: number;
  /** Secondes. */
  smoothTime: number;
};

/**
 * Orientation de l'appareil par paliers. Un palier vaut tant que la gravité
 * latérale (en g) y reste : leurs bornes se chevauchent, d'où l'hystérésis.
 */
export type FoilDeviceRotationLaw = {
  /** Au-delà de cette gravité sur la normale, à plat : l'orientation se fige. */
  uprightLimit: number;
  smoothTime: number;
  /** Dans l'ordre où le client les essaie ; `null` : sans borne. */
  buckets: readonly {
    min: number | null;
    max: number | null;
    degrees: number;
  }[];
};

/** Accéléromètre au repos, en g : x vers la droite de l'écran, z vers l'œil. */
export type FoilGravity = { x: number; z: number };

/**
 * Phase visée pour une carte tournée de `leanX` et `leanY` degrés autour des
 * axes X et Y, au sens de CSS (`rotateX`, `rotateY`).
 *
 * Le client cumule la vitesse du gyroscope : `x += ωy`, `y -= ωx`. Le gyroscope
 * tourne en repère direct, y vers le haut ; CSS a y vers le bas, donc
 * `rotateX` vaut `-θx` et les deux axes s'ajoutent.
 */
export function tiltPhase(
  law: FoilTiltPhaseLaw,
  leanX: number,
  leanY: number,
): [number, number] {
  const gain = (law.perRadian * Math.PI) / 180;
  return [law.rest[0] + leanY * gain, law.rest[1] + leanX * gain];
}

/** Rang du palier en cours après cette lecture ; `null` : encore aucun. */
export function deviceRotationBucket(
  law: FoilDeviceRotationLaw,
  gravity: FoilGravity,
  current: number | null,
): number | null {
  if (Math.abs(gravity.z) >= law.uprightLimit) return current;
  const holds = (index: number) => {
    const { min, max } = law.buckets[index]!;
    return gravity.x >= (min ?? -Infinity) && gravity.x <= (max ?? Infinity);
  };
  if (current !== null && holds(current)) return current;
  const next = law.buckets.findIndex((_, index) => holds(index));
  return next < 0 ? current : next;
}

/** Une valeur qui rejoint sa cible, et sa vitesse. */
export type Damped = { value: number; velocity: number };

/**
 * `Mathf.SmoothDamp` d'Unity, sans vitesse maximale : un ressort à
 * amortissement critique, qui ne dépasse jamais sa cible.
 */
export function smoothDamp(
  { value, velocity }: Damped,
  target: number,
  smoothTime: number,
  deltaTime: number,
): Damped {
  if (deltaTime <= 0) return { value, velocity };
  const omega = 2 / Math.max(0.0001, smoothTime);
  const x = omega * deltaTime;
  const decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = value - target;
  const step = (velocity + omega * change) * deltaTime;
  const next = target + (change + step) * decay;
  if (target - value > 0 === next > target) {
    return { value: target, velocity: 0 };
  }
  return { value: next, velocity: (velocity - omega * step) * decay };
}

/** La valeur est à sa cible, à ce qu'un écran peut montrer près. */
export function isSettled(state: Damped, target: number): boolean {
  return (
    Math.abs(state.value - target) < 1e-4 && Math.abs(state.velocity) < 1e-3
  );
}
