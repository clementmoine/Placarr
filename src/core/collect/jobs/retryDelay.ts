/** Essais d'un job avant l'échec définitif, le premier compris. */
export const BACKGROUND_WORK_MAX_ATTEMPTS = 3;

const FIRST_RETRY_MS = 15_000;
const RETRY_GROWTH = 4;
const MAX_RETRY_MS = 4 * 60_000;
/** Part d'aléa ajoutée au délai, pour ne pas réveiller tous les jobs ensemble. */
const RETRY_JITTER = 0.2;

/**
 * Délai avant de reprendre un job en échec : 15 s, 1 min, puis 4 min au plus,
 * avec jusqu'à 20 % en plus.
 *
 * @param attempts Essais déjà faits, celui qui vient d'échouer compris.
 */
export function backgroundWorkRetryDelayMs(
  attempts: number,
  random: () => number = Math.random,
): number {
  const base = Math.min(
    FIRST_RETRY_MS * RETRY_GROWTH ** Math.max(0, attempts - 1),
    MAX_RETRY_MS,
  );
  return Math.round(base * (1 + RETRY_JITTER * random()));
}
