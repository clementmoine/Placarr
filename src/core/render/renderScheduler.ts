/**
 * Ordonnanceur de rendu (ADR-048, couche 4) : pour un objet montré dans un
 * mode, le rendu à employer — aplati, CSS ou WebGL. Aucun écran ne choisit
 * lui-même : le plafond du mode, les capacités de l'appareil, la place dans
 * le pool de contextes WebGL (`core/render/foil/pool.ts`, partagé par tous les
 * supports) et la visibilité décident.
 *
 * Tout rendu « avancé » a sa version légère en CSS (choix du propriétaire,
 * 9 décembre) : faute de place ou hors de l'écran, l'objet descend d'un cran
 * au lieu de disparaître.
 */

export type RenderLevel = "flat" | "css" | "webgl";
export type PresentationMode = "miniature" | "repos" | "zoom";

const RANK: Record<RenderLevel, number> = { flat: 0, css: 1, webgl: 2 };

function lower(a: RenderLevel, b: RenderLevel): RenderLevel {
  return RANK[a] <= RANK[b] ? a : b;
}

/**
 * Plafond d'un mode : une grille de miniatures reste en CSS (en aplati sur
 * écran tactile, où les masques et filtres d'une longue liste coûtent trop) ;
 * la fiche et le plein écran peuvent monter au WebGL.
 */
export function modeCeiling(
  mode: PresentationMode,
  device: { touch?: boolean } = {},
): RenderLevel {
  if (mode === "miniature") return device.touch ? "flat" : "css";
  return "webgl";
}

type RenderRequest = {
  mode: PresentationMode;
  /** Le meilleur rendu que le support (ou la finition) sait faire. */
  best: RenderLevel;
  touch?: boolean;
};

/** L'objet doit-il demander une place dans le pool de contextes WebGL ? */
export function needsWebglSlot(request: RenderRequest): boolean {
  return lower(modeCeiling(request.mode, request), request.best) === "webgl";
}

export function chooseRender(
  request: RenderRequest & {
    webgl?: { supported: boolean; slot: boolean; visible: boolean };
  },
): RenderLevel {
  const ceiling = lower(modeCeiling(request.mode, request), request.best);
  if (ceiling !== "webgl") return ceiling;
  const webgl = request.webgl;
  return webgl?.supported && webgl.slot && webgl.visible ? "webgl" : "css";
}
