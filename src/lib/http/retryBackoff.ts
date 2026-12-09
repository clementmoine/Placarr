import { abortableDelay } from "./abort";

/** Full jitter, from zero to the exponentially growing cap. */
export function fullJitter(
  baseDelayMs: number,
  attempt: number,
  maxDelayMs = Infinity,
): number {
  return Math.random() * Math.min(baseDelayMs * 2 ** (attempt - 1), maxDelayMs);
}

export async function retryWithBackoff<T>(
  run: () => Promise<T>,
  options: {
    attempts: number;
    signal?: AbortSignal;
    abortError: (reason: unknown) => Error;
    delayAfterFailure: (error: unknown, attempt: number) => number | null;
  },
): Promise<T> {
  const { attempts, signal, abortError, delayAfterFailure } = options;
  for (let attempt = 1; ; attempt++) {
    if (signal?.aborted) throw abortError(signal.reason);
    try {
      return await run();
    } catch (error) {
      if (attempt >= attempts) throw error;
      const delay = delayAfterFailure(error, attempt);
      if (delay === null) throw error;
      await abortableDelay(delay, signal, abortError);
    }
  }
}
