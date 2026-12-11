"use client";

import { useSyncExternalStore } from "react";

export function subscribePageVisible(onChange: () => void): () => void {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}

export function pageVisibleSnapshot(): boolean {
  return document.visibilityState !== "hidden";
}

/**
 * La page est-elle au premier plan ? Faux quand l'utilisateur passe à une
 * autre app, verrouille l'écran ou change d'onglet. Vrai côté serveur.
 */
export function usePageVisible(): boolean {
  return useSyncExternalStore(
    subscribePageVisible,
    pageVisibleSnapshot,
    () => true,
  );
}
