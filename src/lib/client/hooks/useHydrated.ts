import { useSyncExternalStore } from "react";

const subscribeNever = () => () => {};

/**
 * `false` au rendu serveur et à l'hydratation, `true` ensuite. Sert à lire
 * `localStorage` & co. pendant le rendu sans écart d'hydratation, à la place
 * d'un `useEffect(() => setState(...), [])`.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
}
