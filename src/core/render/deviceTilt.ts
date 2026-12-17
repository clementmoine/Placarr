/**
 * Turning a phone's orientation into the lean of a card held in the hand.
 *
 * Kept separate from the listener so the arithmetic — where every mistake in
 * this feature lives — can be tested without a device.
 */

/** A device orientation reading, in degrees, as the browser reports it. */
export type OrientationReading = {
  /** Rotation about the axis out of the screen, 0..360. Null on desktop. */
  alpha?: number | null;
  /** Front-to-back tilt, -180..180. */
  beta: number | null;
  /** Left-to-right tilt, -90..90. */
  gamma: number | null;
};

/** Which way down is, from the device's point of view. */
export type GravityVector = { x: number; y: number; z: number };

/**
 * How far the card leans, and where the light sits.
 *
 * `tiltX` and `tiltY` are named for the axis they *rotate about*, not the input
 * that drives them, and the pairing is crossed: moving sideways turns the card
 * about its vertical axis. Getting that backwards is silent — the card still
 * moves, it just leans into the pointer instead of away from it — so it is
 * pinned by tests rather than left to reading.
 */
export type Lean = {
  tiltX: number;
  tiltY: number;
  lightX: number;
  lightY: number;
};

const DEGREES_TO_RADIANS = Math.PI / 180;

/**
 * Where gravity points, in the device's own frame.
 *
 * Going through a vector rather than using `beta` and `gamma` directly is the
 * whole point: those two are Euler angles, and they degenerate when the phone
 * is held upright — `gamma` flips through its whole range for a tiny real
 * movement, and the card would snap end to end. A direction has no such seam.
 */
export function gravityFromOrientation(
  reading: OrientationReading,
): GravityVector | null {
  const { beta, gamma } = reading;
  if (beta == null || gamma == null) return null;
  if (!Number.isFinite(beta) || !Number.isFinite(gamma)) return null;

  const b = beta * DEGREES_TO_RADIANS;
  const g = gamma * DEGREES_TO_RADIANS;

  return {
    x: -Math.cos(b) * Math.sin(g),
    y: -Math.sin(b),
    z: -Math.cos(b) * Math.cos(g),
  };
}

/**
 * Ce que l'accéléromètre lirait au repos, en g, dans le repère de l'écran : x
 * vers sa droite, z vers l'œil.
 *
 * `screenAngle` est `screen.orientation.angle` : quand la page pivote avec
 * l'appareil, la carte reste droite pour qui la regarde.
 */
export function accelerationFromOrientation(
  reading: OrientationReading,
  screenAngle: number,
): { x: number; z: number } | null {
  const down = gravityFromOrientation(reading);
  if (!down) return null;
  const a = screenAngle * DEGREES_TO_RADIANS;
  // `gravityFromOrientation` a son x vers la gauche de l'appareil.
  return { x: -down.x * Math.cos(a) - down.y * Math.sin(a), z: down.z };
}

/** Matrice appareil → monde du W3C : Z(alpha) · X(beta) · Y(gamma). */
function deviceMatrix(reading: OrientationReading): number[][] | null {
  const { beta, gamma } = reading;
  if (beta == null || gamma == null) return null;
  const angles = [reading.alpha ?? 0, beta, gamma];
  if (!angles.every(Number.isFinite)) return null;
  const [a, b, g] = angles.map((deg) => deg * DEGREES_TO_RADIANS);
  const [ca, sa] = [Math.cos(a!), Math.sin(a!)];
  const [cb, sb] = [Math.cos(b!), Math.sin(b!)];
  const [cg, sg] = [Math.cos(g!), Math.sin(g!)];
  return [
    [ca * cg - sa * sb * sg, -cb * sa, ca * sg + cg * sa * sb],
    [sa * cg + ca * sb * sg, ca * cb, sa * sg - ca * cg * sb],
    [-cb * sg, sb, cb * cg],
  ];
}

/**
 * De combien l'appareil a tourné depuis `from`, autour des axes X et Y de
 * l'écran : degrés au sens de CSS, comme `tiltX` et `tiltY`.
 *
 * C'est l'angle qu'un gyroscope cumule, sans sa dérive. Passer par les matrices
 * évite la couture des angles d'Euler quand l'appareil est tenu droit.
 */
export function deviceTurnSince(
  from: OrientationReading,
  to: OrientationReading,
  screenAngle: number,
): { tiltX: number; tiltY: number } | null {
  const before = deviceMatrix(from);
  const after = deviceMatrix(to);
  if (!before || !after) return null;
  // avant⁻¹ · après : la rotation vue de l'appareil.
  const turn = [0, 1, 2].map((i) =>
    [0, 1, 2].map((j) =>
      [0, 1, 2].reduce((sum, k) => sum + before[k]![i]! * after[k]![j]!, 0),
    ),
  );
  const trace = turn[0]![0]! + turn[1]![1]! + turn[2]![2]!;
  const angle = Math.acos(Math.min(1, Math.max(-1, (trace - 1) / 2)));
  const sine = Math.sin(angle);
  const scale = sine < 1e-6 ? 0 : angle / (2 * sine) / DEGREES_TO_RADIANS;
  const x = (turn[2]![1]! - turn[1]![2]!) * scale;
  const y = (turn[0]![2]! - turn[2]![0]!) * scale;
  const a = screenAngle * DEGREES_TO_RADIANS;
  return {
    // CSS a son axe Y vers le bas : le sens de X s'inverse.
    tiltX: -(x * Math.cos(a) - y * Math.sin(a)),
    tiltY: x * Math.sin(a) + y * Math.cos(a),
  };
}

/**
 * Blend a new reading into the previous one.
 *
 * Raw orientation is noisy enough that a card sitting on a table visibly
 * jitters. `weight` is how much of the new reading to take: small is smooth
 * and laggy, large is responsive and twitchy.
 */
export function smoothGravity(
  previous: GravityVector | null,
  next: GravityVector,
  weight: number,
): GravityVector {
  if (!previous) return next;
  const w = Math.min(1, Math.max(0, weight));
  return {
    x: previous.x + (next.x - previous.x) * w,
    y: previous.y + (next.y - previous.y) * w,
    z: previous.z + (next.z - previous.z) * w,
  };
}

/**
 * Lean, relative to however the phone happened to be held at the start.
 *
 * The first reading becomes the neutral position rather than assuming the
 * device is flat: nobody holds a phone at zero degrees, and without this the
 * card starts already tipped over and can never come back to rest.
 */
export function leanFromGravity(
  gravity: GravityVector,
  baseline: GravityVector,
  maxTilt: number,
): Lean {
  const clamp = (value: number) => Math.min(1, Math.max(-1, value));
  // Un téléphone se tient presque vertical : la gravité varie peu pour un
  // petit mouvement du poignet. On amplifie donc l'écart avant le clamp pour
  // que le tilt suive le geste sans exiger une grande amplitude.
  const SENSITIVITY = 1.5;
  // Sideways gravity turns the card around its vertical axis, and vice versa —
  // the same pairing the pointer uses, so both inputs feel like one gesture.
  const sideways = clamp((gravity.x - baseline.x) * SENSITIVITY);
  const forward = clamp((gravity.y - baseline.y) * SENSITIVITY);

  return {
    tiltY: sideways * maxTilt,
    tiltX: -forward * maxTilt,
    // Where the light sits, as a percentage across the card. Centre is 50.
    lightX: 50 + sideways * 50,
    lightY: 50 + forward * 50,
  };
}

/**
 * Whether this browser will hand over orientation only after being asked.
 *
 * iOS 13 made the sensor opt-in behind a call that must come from a user
 * gesture, so the effect cannot simply start listening — something has to be
 * tapped first, and only on that platform.
 */
export function orientationNeedsPermission(
  eventClass: unknown,
): eventClass is { requestPermission: () => Promise<string> } {
  return (
    typeof eventClass === "function" &&
    typeof (eventClass as { requestPermission?: unknown }).requestPermission ===
      "function"
  );
}

/**
 * Whether this device is worth asking for orientation tilt.
 *
 * Desktop Safari (and some WebKit builds) expose
 * `DeviceOrientationEvent.requestPermission` even with no gyro that a card can
 * follow — showing “Tilt” there is a dead prompt. Require a real orientation
 * API plus a touch / coarse-pointer surface (phone, tablet).
 */
export function deviceCanProvideOrientationTilt(env?: {
  hasDeviceOrientationEvent?: boolean;
  maxTouchPoints?: number;
  coarsePointer?: boolean;
}): boolean {
  const hasEvent =
    env?.hasDeviceOrientationEvent ??
    (typeof window !== "undefined" && "DeviceOrientationEvent" in window);
  if (!hasEvent) return false;

  const touchPoints =
    env?.maxTouchPoints ??
    (typeof navigator !== "undefined" ? navigator.maxTouchPoints : 0);
  if (touchPoints > 0) return true;

  const coarse =
    env?.coarsePointer ??
    (typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(pointer: coarse)").matches);
  return coarse;
}

/**
 * The lean a pointer at (x, y) should produce, both as percentages of the card.
 *
 * Shares its shape with {@link leanFromGravity} so the pointer and the phone
 * hand the renderer the same thing. The card leans *away* from the pointer, the
 * way one tips under a finger.
 */
export function leanFromPointer(x: number, y: number, maxTilt: number): Lean {
  const clamp = (value: number) => Math.min(100, Math.max(0, value));
  const px = clamp(x);
  const py = clamp(y);
  return {
    tiltY: ((px - 50) / 50) * maxTilt,
    tiltX: ((py - 50) / 50) * -maxTilt,
    lightX: px,
    lightY: py,
  };
}

/**
 * Remap screen-space lean into card-local lean when the face is CSS-rotated by
 * `faceQuarterTurns * 90°` (BREAK / TURBO / Location). WebGL UVs stay portrait;
 * the oriented media rotator spins the canvas. Without this, pointer axes tip
 * the wrong card edges and landscape foils feel renversés.
 *
 * Rotates light offsets and crossed tilt degrees by −turns·90° (inverse of the
 * display rotate).
 */
export function leanForFaceQuarterTurns(
  lean: Lean,
  faceQuarterTurns: number | null | undefined = 0,
): Lean {
  const turns = ((Math.round(faceQuarterTurns ?? 0) % 4) + 4) % 4;
  if (turns === 0) return lean;

  let lx = lean.lightX - 50;
  let ly = lean.lightY - 50;
  let tiltX = lean.tiltX;
  let tiltY = lean.tiltY;
  for (let i = 0; i < turns; i++) {
    // Light offset −90°: (x, y) → (y, −x).
    const nextLx = ly;
    const nextLy = -lx;
    lx = nextLx;
    ly = nextLy;
    // Gesture tip (tiltY, −tiltX) rotates the same way → (tiltX', tiltY').
    const nextTiltX = tiltY;
    const nextTiltY = -tiltX;
    tiltX = nextTiltX;
    tiltY = nextTiltY;
  }
  return {
    lightX: lx + 50,
    lightY: ly + 50,
    tiltX,
    tiltY,
  };
}
