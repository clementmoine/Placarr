"use client";

/** Chaîne de recherche (`?a=b`) de l'URL courante avec ce paramètre posé ou retiré. */
export function searchWithParam(name: string, value: string | null): string {
  const params = new URLSearchParams(window.location.search);
  if (value) params.set(name, value);
  else params.delete(name);
  return `?${params.toString()}`;
}

/**
 * Remplace l'URL sans navigation Next (saisie en cours : pas de rechargement
 * de la page à chaque frappe). L'état d'historique de Next est conservé.
 */
export function replaceUrlQuietly(search: string): void {
  const url = `${window.location.pathname}${search}`;
  const state = { ...window.history.state, as: url, url };
  try {
    History.prototype.replaceState.call(window.history, state, "", url);
  } catch {
    window.history.replaceState(state, "", url);
  }
}
