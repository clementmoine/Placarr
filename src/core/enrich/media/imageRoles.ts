/**
 * Vocabulaire commun du rôle d'une image de source : **quelle face** de
 * l'objet elle montre, et pour quelle région. Une source traduit ses propres
 * libellés (« Versos », « Rear », « Manual Front »…) vers ces faces dans son
 * module, puis écrit le rôle avec `imageRole` ; le cœur le relit
 * (`resolveAttachmentDisplayKind`, `resolveAttachmentDisplayRegion`) sans
 * connaître la source. Une image dont la source ne dit pas la face garde la
 * région seule et le type `image` : nature inconnue, honnêtement.
 *
 * Voir `docs/image_roles.md`.
 */

export const IMAGE_FACES = [
  /** Face avant de la boîte, de la pochette, de la couverture (type `cover`). */
  "front",
  "back",
  "spine",
  /** Disque (photo ou scan). */
  "disc",
  /** Étiquette seule du support, à plat. */
  "label",
  /** Cartouche ou carte de jeu. */
  "cart",
  /** Étiquette de tranche d'une cartouche. */
  "cart-end",
  /** Support dont le média (disque ou cartouche) dépend de la plateforme. */
  "support",
  /** Notice, livret. */
  "manual",
  /** Page intérieure (planche de BD, page de livre). */
  "page",
  /**
   * Affiche de l'œuvre (sortie en salle, diffusion), pas la jaquette d'une
   * édition : montrée seulement faute de vraie face de l'objet.
   */
  "poster",
] as const;

export type ImageFace = (typeof IMAGE_FACES)[number];

/**
 * Rôle persisté d'une image : `<face>-<région>`, ou la région seule pour la
 * face avant (grammaire historique des jaquettes, relue par le classement des
 * couvertures).
 */
export function imageRole(face: ImageFace, region?: string | null): string {
  const code = region?.trim().toLowerCase();
  if (face === "front") return code || "front";
  return code ? `${face}-${code}` : face;
}
