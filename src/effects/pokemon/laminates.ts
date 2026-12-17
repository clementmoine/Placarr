/**
 * Laminé (« cast and cure ») d'une carte Live : la plaque que son manifeste
 * nomme. Donnée de la carte, pas règle de finish (`data/<pack>/foil/laminates.json`).
 */
import { loadLaminates, loadLiveFoilMasks } from "@/lib/foilMetaLoad";

import { foilManifestToShader } from "./foilNames";

export type LaminatesFile = {
  version: number;
  /** Objet et champ du client qui portent chaque entrée. */
  source: string;
  /** Séries dont les manifestes ont été lus : une carte absente n'a pas de laminé. */
  read: string[];
  /**
   * `bundle::variante` → texture partagée liée comme plaque du laminé, et nom
   * du foil (`_f`) que le même manifeste porte.
   */
  cards: Record<string, { foil: string; plate: string }>;
};

export const FOIL_LAMINATES_VERSION = 1;

export function laminateKey(bundle: string, variant: string): string {
  return `${bundle.trim().toLowerCase()}::${variant.trim().toLowerCase()}`;
}

/** `me2-5_fr_003` → `me2-5_fr` : ce que le client livre ensemble. */
export function laminateSeries(bundle: string): string {
  return bundle
    .trim()
    .toLowerCase()
    .replace(/_[^_]*$/, "");
}

/** La série de cette carte a été relevée : son laminé, ou son absence, est attesté. */
export function laminateAttested(bundle: string): boolean {
  return Boolean(loadLaminates().read?.includes(laminateSeries(bundle)));
}

/**
 * Plaque du laminé d'un tirage ; `null` : pas de laminé, ou carte non relevée.
 * Le relevé distingue `ph`, `sph` et `mph` ; l'appelant ne connaît parfois que
 * `std` ou `ph` et nomme alors la plaque blanche, qui porte la vraie variante.
 */
export function laminateForPrint(print: {
  bundleId?: string | null;
  variant?: string | null;
  maskTex?: string | null;
}): string | null {
  if (!print.bundleId) return null;
  const plate = /(?:_wp_|mask-)(sph|mph)(?:[_.]|$)/i.exec(print.maskTex ?? "");
  const variant = plate?.[1] ?? print.variant ?? "std";
  const { cards } = loadLaminates();
  return cards?.[laminateKey(print.bundleId, variant)]?.plate ?? null;
}

/**
 * Plaque que portent, dans le client, les cartes de ce finish rangées sous cet
 * état de laminé (`foil_mask` du catalogue Live). Pour un appelant qui connaît
 * l'état mais pas la carte (playroom, banc).
 */
export function laminateForFoilMask(
  finish: string,
  foilMask: string,
): string | null {
  const { cards } = loadLaminates();
  if (!cards) return null;
  for (const [key, mask] of Object.entries(loadLiveFoilMasks())) {
    const card = mask === foilMask ? cards[key] : undefined;
    if (card && foilManifestToShader(card.foil) === finish) return card.plate;
  }
  return null;
}
