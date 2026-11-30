/**
 * Champs d'Affiche envoyés à l'enregistrement de la fiche.
 *
 * À l'ouverture, le formulaire reçoit l'Affiche affichée (choix automatique)
 * sans la marquer modifiée. La renvoyer sans mode la recopiait dans
 * `/uploads/` et la faisait passer pour un choix de l'utilisateur
 * (`isHonoredUserCoverPin`) : enregistrer un autre champ figeait l'Affiche.
 * Sans choix ni modification, on n'envoie donc rien.
 */
export function coverFieldsForSubmit<T>(input: {
  imageUrl: T;
  coverMode: "auto" | "pinned" | null | undefined;
  imageTouched: boolean;
}): { imageUrl?: T; coverMode?: "auto" | "pinned" | null } {
  const coverMode = input.coverMode ?? null;
  if (!coverMode && !input.imageTouched) return {};
  return { imageUrl: input.imageUrl, coverMode };
}
