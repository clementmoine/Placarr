/**
 * Async concurrency helpers — queues, caps, serialization, event-loop yield.
 */
import PQueue from "p-queue";

export type QueuePriority = "high" | "normal";

/** File à concurrence bornée avec priorité haute (interactive) vs normale (background). */
export class AsyncQueue {
  private readonly queue: PQueue;

  constructor(concurrency: number) {
    this.queue = new PQueue({ concurrency });
  }

  run<T>(fn: () => Promise<T>, priority: QueuePriority = "normal"): Promise<T> {
    const result = Promise.withResolvers<T>();
    // Let callers observe completion before the next queued task starts.
    void this.queue
      .add(
        async () => {
          try {
            result.resolve(await fn());
          } catch (error) {
            result.reject(error);
          }
        },
        { priority: priority === "high" ? 1 : 0 },
      )
      .catch(result.reject);
    return result.promise;
  }

  /** Résolu quand plus rien n'attend ni ne tourne dans la file. */
  async onIdle(): Promise<void> {
    await this.queue.onIdle();
  }
}

/** Runs async work over items with a fixed concurrency cap. */
export async function runWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
  options?: {
    signal?: AbortSignal;
    /** Pause après chaque élément, par file (politesse envers un site). */
    delayMs?: number;
  },
): Promise<R[]> {
  if (items.length === 0) return [];

  const results: R[] = new Array(items.length);
  let nextIndex = 0;

  async function runWorker(): Promise<void> {
    while (nextIndex < items.length) {
      if (options?.signal?.aborted) return;
      const currentIndex = nextIndex;
      nextIndex += 1;
      results[currentIndex] = await worker(items[currentIndex], currentIndex);
      if (options?.delayMs && options.delayMs > 0) {
        await sleep(options.delayMs);
      }
    }
  }

  await Promise.all(
    Array.from(
      { length: Math.min(Math.max(1, concurrency), items.length) },
      runWorker,
    ),
  );

  return results;
}

/** Serializes async work so only one caller runs at a time. */
export function createSerializeAsync() {
  let chain: Promise<unknown> = Promise.resolve();

  return {
    run<T>(fn: () => Promise<T>): Promise<T> {
      const next = chain.then(fn, fn);
      chain = next.then(
        () => undefined,
        () => undefined,
      );
      return next;
    },
  };
}

/**
 * Attente de `ms` millisecondes, la seule du dépôt (règle ESLint). Avec un
 * signal, l'attente s'interrompt dès l'annulation (job annulé, délai de la
 * file) et rejette avec la raison du signal, ou une `AbortError`.
 */
export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const abortReason = () =>
      signal?.reason instanceof Error
        ? signal.reason
        : new DOMException("Attente annulée", "AbortError");
    if (signal?.aborted) {
      reject(abortReason());
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortReason());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Let the Node event loop flush pending I/O (HTTP, timers) before continuing.
 *
 * Used inside worker slots and residual in-process pools so long synchronous
 * stretches (HTML parse, sharp setup) do not starve other queued work.
 */
export function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => {
    setImmediate(resolve);
  });
}

/**
 * Résultat d'une promesse si elle aboutit dans le délai, sinon `null` (délai
 * dépassé ou erreur) — pour un travail facultatif qui ne doit rien bloquer.
 */
export function settleWithin<T>(
  promise: Promise<T>,
  ms: number,
): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch(() => {
        clearTimeout(timer);
        resolve(null);
      });
  });
}
