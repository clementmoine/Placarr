/**
 * Une seule porte vers `localStorage` (préférences, interrupteurs de
 * diagnostic). Rend `null` / `false` hors navigateur, en navigation privée ou
 * quota plein, au lieu que chaque appelant ait son `try / catch`.
 * Pendant pour IndexedDB : `idbStore.ts`.
 */

function storage(): Storage | null {
  if (typeof window === "undefined" || !window) return null;
  return window.localStorage ?? null;
}

export function readLocalValue(key: string): string | null {
  try {
    return storage()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

/** `null` efface la clé. Rend `false` si le stockage a refusé. */
export function writeLocalValue(key: string, value: string | null): boolean {
  try {
    const store = storage();
    if (!store) return false;
    if (value === null) store.removeItem(key);
    else store.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}
