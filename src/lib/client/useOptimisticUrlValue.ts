"use client";

import { useCallback, useState } from "react";

/**
 * Instant UI value while `router.replace` catches up the URL search params.
 *
 * `pending === null` means “follow the URL”. A pending `{ value }` wins until
 * `urlValue` equals it (Object.is), then clears — so a click never waits on
 * Next.js searchParams before the segmented control / tabs update.
 */
export function useOptimisticUrlValue<T>(urlValue: T): {
  value: T;
  setOptimistic: (next: T) => void;
  clearOptimistic: () => void;
} {
  const [pending, setPending] = useState<{ value: T } | null>(null);

  // L'URL a rattrapé la valeur optimiste : on relâche pendant le rendu
  // (pattern React « ajuster l'état sur changement de props »), pas dans un effet.
  if (pending != null && Object.is(pending.value, urlValue)) {
    setPending(null);
  }

  const setOptimistic = useCallback((next: T) => {
    setPending({ value: next });
  }, []);

  const clearOptimistic = useCallback(() => {
    setPending(null);
  }, []);

  return {
    value: pending != null ? pending.value : urlValue,
    setOptimistic,
    clearOptimistic,
  };
}
