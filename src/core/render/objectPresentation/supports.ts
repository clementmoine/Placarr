/**
 * Registre des supports physiques (ADR-048, couche 1) : pour chaque support,
 * les faces qu'il a physiquement et le repli de chacune quand aucune image ne
 * la montre. `describeObject` ne déclare que ces faces ; les rendus et la
 * couche de mouvements lisent ce registre plutôt qu'une liste par écran.
 */

/** Support qu'un objet présente, du plus spécifique au repli. */
export type SupportKind =
  "cartridge" | "disc" | "case" | "book" | "console" | "flat" | "placeholder";

/** Faces qu'un support peut déclarer. */
export type FaceKind = "front" | "back" | "spine" | "top" | "end";

/**
 * Ce que montre une face sans image :
 * - `unavailable` : le support dessiné, avec un visuel « indisponible » à la
 *   place de l'image attendue (étiquette, face imprimée) ;
 * - `drawn` : la surface propre du support (dos de coque, dessous optique,
 *   tranche unie), qui n'est pas une image de l'objet ;
 * - `absent` : la face n'est pas montrée, le modèle ne s'y tourne pas ;
 * - `icon` : l'icône du type d'étagère (aucun modèle à dessiner).
 */
export type FaceFallback = "unavailable" | "drawn" | "absent" | "icon";

export type SupportSpec = {
  /** Faces physiques du support ; la face avant est toujours là. */
  faces: { front: FaceFallback } & Partial<
    Record<Exclude<FaceKind, "front">, FaceFallback>
  >;
  /**
   * Faces autres que l'avant que l'utilisateur peut poser dans la fenêtre
   * d'édition (un onglet chacune) ; l'avant a toujours le sien.
   */
  editable?: Exclude<FaceKind, "front">[];
};

export const SUPPORTS: Record<SupportKind, SupportSpec> = {
  /** Cartouche, carte de jeu, disque sous coque (UMD) : coque et étiquette. */
  cartridge: {
    faces: { front: "unavailable", back: "drawn", end: "drawn" },
    editable: ["end"],
  },
  /** Disque nu : face imprimée, dessous optique dessiné. */
  disc: { faces: { front: "unavailable", back: "drawn" } },
  /**
   * Boîtier : n'est choisi qu'avec un avant et un dos. Sans image de tranche,
   * le modèle ne se tourne pas vers elle (E6).
   */
  case: {
    faces: { front: "absent", back: "absent", spine: "absent" },
    editable: ["back", "spine"],
  },
  /**
   * Livre : couverture ; sans dos ni tranche connus, le modèle ne s'y tourne
   * pas (E6). La tranche haute est le bloc de pages, dessiné sans image.
   */
  book: {
    faces: { front: "absent", back: "absent", spine: "absent", top: "drawn" },
    editable: ["back", "spine", "top"],
  },
  /**
   * Console nue : son modèle 3D est l'objet lui-même, sans image à poser
   * (`core/render/consoleModels.ts`).
   */
  console: { faces: { front: "drawn" } },
  /** Carte, affiche, jaquette à plat ; le dos n'existe qu'avec son image. */
  flat: { faces: { front: "absent", back: "absent" } },
  /** Rien à montrer : l'icône du type. */
  placeholder: { faces: { front: "icon" } },
};

/** Supports dont le modèle se dessine même sans aucune image de l'objet. */
export function supportDrawsWithoutImage(support: SupportKind): boolean {
  const front = SUPPORTS[support].faces.front;
  return front === "unavailable" || front === "drawn";
}

/** Supports dessinés en modèle (3D ou dessin du support), pas une image à plat. */
export function supportHasModel(support: SupportKind): boolean {
  return support !== "flat" && support !== "placeholder";
}
