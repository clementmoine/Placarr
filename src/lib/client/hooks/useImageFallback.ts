"use client";

import { useCallback, useMemo, useState } from "react";

type ImageAttempt = { key: string; index: number };

export function advanceImageAttempt(
  current: ImageAttempt,
  failed: ImageAttempt,
): ImageAttempt {
  // Two views can report the same failure before React renders the next URL.
  return current === failed
    ? { ...current, index: current.index + 1 }
    : current;
}

/**
 * Try an ordered list of image sources. Key the rendered image by its source
 * so a replaced element cannot report a failure for the next attempt.
 */
export function useImageFallback(
  candidates: readonly string[],
  { keepLast = false }: { keepLast?: boolean } = {},
) {
  const key = useMemo(() => JSON.stringify(candidates), [candidates]);
  const [current, setAttempt] = useState<ImageAttempt>({ key, index: 0 });
  if (current.key !== key) setAttempt({ key, index: 0 });

  const src = candidates[current.index] ?? null;
  const advance = useCallback(() => {
    if (src === null || (keepLast && current.index + 1 >= candidates.length)) {
      return false;
    }

    setAttempt((attempt) => advanceImageAttempt(attempt, current));
    return true;
  }, [candidates.length, current, keepLast, src]);

  return { src, advance };
}
