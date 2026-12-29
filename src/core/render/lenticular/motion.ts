/**
 * Mouvement de la vue d'une carte lenticulaire, commun aux rendus CSS et WebGL.
 *
 * La vue suit la main sans à-coup. Quand la main s'arrête entre deux images,
 * elle glisse vers la plus proche : une carte immobile montre une image nette.
 */
export type LenticularView = { x: number; y: number };

type Grid = { cols: number; rows: number };

/** Main arrêtée depuis ce temps : la carte se pose sur une image. */
const REST_DELAY_MS = 220;
/** En deçà, c'est un tremblement de la main ou du capteur, pas un geste. */
const REST_RADIUS = 0.035;
/** Temps de réponse : court sous la main, plus long pour se poser. */
const FOLLOW_MS = 45;
const SETTLE_MS = 130;
const DONE = 0.0008;

const clamp01 = (value: number): number =>
  value < 0 ? 0 : value > 1 ? 1 : value;

/** La vue, de 0 à 1 sur chaque axe, où l'image la plus proche est nette. */
export function nearestFaceView(
  grid: Grid,
  view: LenticularView,
): LenticularView {
  const snap = (value: number, faces: number) =>
    faces > 1 ? Math.round(clamp01(value) * (faces - 1)) / (faces - 1) : value;
  return { x: snap(view.x, grid.cols), y: snap(view.y, grid.rows) };
}

const distance = (a: LenticularView, b: LenticularView): number =>
  Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

export type LenticularMotion = {
  /** Où la main amène la vue. */
  setTarget(view: LenticularView, now: number): void;
  /** Avance jusqu'à `now` ; `moving` : il faut une image de plus. */
  step(now: number): { view: LenticularView; moving: boolean };
};

export function createLenticularMotion(
  grid: Grid,
  start: LenticularView,
  options: { reducedMotion?: boolean } = {},
): LenticularMotion {
  let view = start;
  let target = start;
  /** Dernière place franche de la main, et son heure. */
  let anchor = start;
  let movedAt = Number.NEGATIVE_INFINITY;
  let steppedAt: number | null = null;

  return {
    setTarget(next, now) {
      target = { x: clamp01(next.x), y: clamp01(next.y) };
      if (distance(target, anchor) <= REST_RADIUS) return;
      anchor = target;
      movedAt = now;
    },
    step(now) {
      const resting = now - movedAt >= REST_DELAY_MS;
      const goal = resting ? nearestFaceView(grid, anchor) : target;
      const elapsed = steppedAt === null ? 16 : Math.min(64, now - steppedAt);
      const follow = options.reducedMotion
        ? 1
        : 1 - Math.exp(-elapsed / (resting ? SETTLE_MS : FOLLOW_MS));
      view = {
        x: view.x + (goal.x - view.x) * follow,
        y: view.y + (goal.y - view.y) * follow,
      };
      const arrived = distance(view, goal) < DONE;
      if (arrived) view = goal;
      const moving = !(arrived && resting);
      steppedAt = moving ? now : null;
      return { view, moving };
    },
  };
}
