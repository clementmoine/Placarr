/**
 * Onglets d'images de la fenêtre d'édition (ADR-048, étape 6), générés depuis
 * les faces éditables du support que l'objet présente une fois complet
 * (registre `SUPPORTS`) : une seule source pour l'affichage et l'édition.
 */
import {
  editableBoxFaceSlots,
  type BoxFaceSlot,
} from "@/core/enrich/media/resolveBoxFaces";
import {
  isLooseDiscShelfPresentation,
  isLooseShellShelfPresentation,
} from "@/core/enrich/media/opticalDisc";
import { contentObjectForm } from "@/core/schemas/content-types";
import {
  SUPPORTS,
  type FaceKind,
  type SupportKind,
} from "@/core/render/objectPresentation/supports";

export type EditableFace = Exclude<FaceKind, "front">;

type EditingInput = {
  shelfType?: string | null;
  condition?: string | null;
  platformKey?: string | null;
  /** Un tirage de carte : son dos est celui du jeu, jamais une image à poser. */
  isCard?: boolean;
  /** Faces dont une image est connue (source ou choix de l'utilisateur). */
  known?: Partial<Record<EditableFace, boolean>>;
};

/**
 * Le support que l'édition prépare : celui que la description donnerait à
 * l'objet avec les faces qu'on lui connaît (règles de `describeObject`) — un
 * dos ou une tranche posés font d'un objet à plat un boîtier.
 */
export function editingSupport(input: EditingInput): SupportKind {
  const { shelfType, condition, platformKey } = input;
  if (isLooseShellShelfPresentation(condition, shelfType, platformKey))
    return "cartridge";
  if (isLooseDiscShelfPresentation(condition, shelfType, platformKey))
    return "disc";
  if (condition === "loose" || input.isCard) return "flat";
  if (contentObjectForm(shelfType) === "book") return "book";
  const boxShelf = editableBoxFaceSlots({ shelfType, condition }).length > 0;
  return boxShelf || input.known?.back || input.known?.spine ? "case" : "flat";
}

/**
 * Onglets à proposer : les faces éditables du support préparé (registre),
 * dans l'ordre du registre —
 * - un livre : Dos et Tranche, toujours ;
 * - un boîtier : les faces que son étagère attend toujours (jeu, film : Dos et
 *   Tranche ; album : Dos), et les autres dès qu'une image en est connue ;
 * - une cartouche : le dessus quand son modèle porte une étiquette de tranche.
 */
export function editableFaceTabs(
  input: EditingInput & { cartridgeHasEndLabel?: boolean },
): EditableFace[] {
  const support = editingSupport(input);
  const editable = SUPPORTS[support].editable ?? [];
  if (support === "cartridge")
    return input.cartridgeHasEndLabel ? editable : [];
  if (support !== "case") return [...editable];
  const slots: readonly BoxFaceSlot[] = editableBoxFaceSlots(input);
  return editable.filter(
    (face) => slots.includes(face as BoxFaceSlot) || input.known?.[face],
  );
}
