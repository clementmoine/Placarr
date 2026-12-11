/**
 * Frame-driven vision loop: requestVideoFrameCallback when available,
 * requestAnimationFrame fallback. Skips a frame when the previous pass is
 * still marked busy (backpressure); otherwise schedules the next after work.
 */

export type VideoFrameLoopHandle = {
  stop: () => void;
};

type VideoWithFrameCallback = HTMLVideoElement & {
  requestVideoFrameCallback?: (
    cb: (now: number, meta: unknown) => void,
  ) => number;
  cancelVideoFrameCallback?: (id: number) => void;
};

export type VideoFrameLoopOptions = {
  /**
   * When true at the start of a presented frame, skip work and wait for the
   * next frame (caller still mid-pass). Default: always run.
   */
  isBusy?: () => boolean;
  /**
   * Écart minimal entre deux passages (ms, horloge de l'image présentée).
   * La vidéo présente jusqu'à 30–60 images/s ; chaque passage lit des pixels
   * et alloue des tableaux : sur iPhone, ces déchets s'ajoutaient à la vidéo
   * jusqu'à faire tuer la page. Défaut : chaque image.
   */
  minIntervalMs?: number;
};

/**
 * Schedule `onFrame` once per presented video frame (or rAF).
 */
export function startVideoFrameLoop(
  video: HTMLVideoElement | null | undefined,
  onFrame: () => void,
  opts?: VideoFrameLoopOptions,
): VideoFrameLoopHandle {
  let stopped = false;
  let rafId: number | null = null;
  let vfcId: number | null = null;
  let passBusy = false;
  let lastRunAt = Number.NEGATIVE_INFINITY;

  const tick = (now: number) => {
    if (stopped) return;
    const minInterval = opts?.minIntervalMs ?? 0;
    if (now - lastRunAt < minInterval) {
      schedule();
      return;
    }
    if (passBusy || opts?.isBusy?.()) {
      // Drop this frame; ask for the next one.
      schedule();
      return;
    }
    passBusy = true;
    lastRunAt = now;
    try {
      onFrame();
    } catch {
      /* soft */
    } finally {
      passBusy = false;
      if (!stopped) schedule();
    }
  };

  const schedule = () => {
    if (stopped) return;
    const v = video as VideoWithFrameCallback | null | undefined;
    if (v && typeof v.requestVideoFrameCallback === "function") {
      vfcId = v.requestVideoFrameCallback((now) => {
        vfcId = null;
        tick(now);
      });
      return;
    }
    rafId = requestAnimationFrame((now) => {
      rafId = null;
      tick(now);
    });
  };

  schedule();

  return {
    stop: () => {
      stopped = true;
      const v = video as VideoWithFrameCallback | null | undefined;
      if (vfcId != null && v?.cancelVideoFrameCallback) {
        v.cancelVideoFrameCallback(vfcId);
      }
      if (rafId != null) cancelAnimationFrame(rafId);
    },
  };
}
