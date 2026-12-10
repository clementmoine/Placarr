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
