"use client";

import { useInsertionEffect } from "react";

const asked = new Set<string>();

/**
 * Charge une feuille une fois pour la page, et l'y laisse.
 *
 * Pas de `<link precedence>` : React retient alors l'affichage de tout ce qui
 * change en même temps, canvas WebGL compris, tant que la feuille n'est pas là.
 */
export function useStylesheet(href: string): void {
  useInsertionEffect(() => {
    if (asked.has(href)) return;
    asked.add(href);
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    document.head.append(link);
  }, [href]);
}
