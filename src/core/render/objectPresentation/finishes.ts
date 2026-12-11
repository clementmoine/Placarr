/**
 * Finitions et emballage des objets (ADR-048, étape 5) : quelle couche se
 * pose sur quelle face. Un seul moteur pour toutes :
 * - `foil` : la face à plat d'une carte brillante, rendue par le moteur foil
 *   (recettes CSS ou matériaux WebGL des packs d'effets, ADR-005 ; le pack
 *   retombe sur le brillant maison quand il n'a pas de rendu dédié) ;
 * - `optical` : le dessous d'un disque (anneaux, irisations, teinte du
 *   support) ;
 * - `house` : le brillant maison, pour la face avant de tout autre support
 *   déclaré brillant (boîtier, livre, cartouche, disque).
 * Le sachet scellé n'est pas une finition : c'est une enveloppe autour de
 * l'objet (`objectWrapping`).
 */
import type { OpticalDiscKind } from "@/core/enrich/media/opticalDisc";
import { isSealedFinish } from "@/core/render/sealedBag";
import type {
  FaceKind,
  SupportKind,
} from "@/core/render/objectPresentation/supports";

export type FaceFinish =
  | { kind: "foil"; finish: string }
  | { kind: "optical"; disc: OpticalDiscKind }
  | { kind: "house" };

export type ObjectWrapping = "sealed-bag" | null;

/** Une finition déclarée brillante : ni vide, ni `None`, ni un emballage. */
function shiny(finish: string | null | undefined): finish is string {
  const value = (finish ?? "").trim();
  return Boolean(value) && !/^none$/i.test(value) && !isSealedFinish(value);
}

export function faceFinish(input: {
  support: SupportKind;
  face: FaceKind;
  /** Finition déclarée de l'objet (tirage de carte, édition brillante…). */
  finish?: string | null;
  opticalKind?: OpticalDiscKind;
  /** Édition brillante déclarée sur l'objet (`Item.faces.front.finish`). */
  shinyEdition?: boolean;
}): FaceFinish | null {
  const { support, face, finish } = input;
  if (support === "disc" && face === "back")
    return { kind: "optical", disc: input.opticalKind ?? "generic" };
  if (face !== "front") return null;
  // Une édition brillante n'a de rendu que sur un support à modèle.
  if (!shiny(finish))
    return input.shinyEdition && support !== "flat" && support !== "placeholder"
      ? { kind: "house" }
      : null;
  if (support === "flat") return { kind: "foil", finish: finish.trim() };
  if (support === "placeholder") return null;
  return { kind: "house" };
}

export function objectWrapping(input: {
  finish?: string | null;
  sealedBag?: boolean | null;
}): ObjectWrapping {
  return input.sealedBag || isSealedFinish(input.finish) ? "sealed-bag" : null;
}

/** Période d'un passage du brillant maison (secondes). */
const HOUSE_SHINE_PERIOD = 6.5;

/**
 * Position du reflet du brillant maison à `seconds` sur l'horloge commune :
 * `--combined` de `.holo-flare-shimmer`, de 0 % (hors champ d'un côté) à
 * 200 % (hors champ de l'autre), aller-retour doux.
 */
export function houseShineSweep(seconds: number): number {
  return 100 - 100 * Math.cos((seconds * 2 * Math.PI) / HOUSE_SHINE_PERIOD);
}

/**
 * Le lobe du reflet, mesuré sur `.holo-flare-shimmer__sweep::after`
 * (`globals.css`) : une bande de 20 % de la hauteur de la face, opacité 0,7,
 * fondue en lumière douce. Les rendus WebGL dessinent la même bande.
 */
export const HOUSE_SHINE_BAND = { halfHeight: 0.1, opacity: 0.7 } as const;

/**
 * Centre de la bande sur la face (0 = bord haut, 1 = bord bas) pour un
 * balayage `houseShineSweep` : le lobe CSS, centré à 50 %, est translaté de
 * `balayage − 100 %`.
 */
export function houseShineBandCenter(sweepPercent: number): number {
  return 0.5 + (sweepPercent - 100) / 100;
}

/** Centre de bande hors de toute face : le reflet est éteint. */
export const HOUSE_SHINE_OFF = -10;

/**
 * Le même lobe en GLSL, pour les rendus WebGL : `houseShine(couleur, y,
 * centre)` éclaire `couleur` en lumière douce (fusion `soft-light` avec du
 * blanc : `c · (2 − c)`) selon la distance de `y` au centre de la bande.
 */
export const HOUSE_SHINE_GLSL = `
vec3 houseShine(vec3 color, float y, float center) {
  float lobe = clamp(1.0 - abs(y - center) / ${HOUSE_SHINE_BAND.halfHeight.toFixed(3)}, 0.0, 1.0);
  return mix(color, color * (2.0 - color), ${HOUSE_SHINE_BAND.opacity.toFixed(3)} * lobe);
}`;
