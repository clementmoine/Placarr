/**
 * Révision des règles d'enrichissement (rapprochement des titres, rôles et
 * filtres d'images, choix des sources…). Chaque fiche enregistre celle qui l'a
 * produite (`Metadata.enrichmentRevision`) ; le worker rafraîchit de lui-même,
 * par petits lots, les fiches d'une révision plus ancienne.
 *
 * À incrémenter dès qu'un changement modifie ce qu'un enrichissement
 * enregistre pour une fiche déjà en collection : un correctif de règle profite
 * alors à toutes les fiches, sans retouche en base ni bouton « Rafraîchir ».
 *
 * 1 : révision initiale (cartouche LaunchBox rangée en support, titre collé
 *     LaunchBox, tranches ScreenScraper étroites, images servies par un script
 *     plus prises pour un autre produit).
 * 2 : un nom de fichier opaque (`r2_c3f338dd-…`, empreinte, numéro) n'est
 *     plus comparé au titre — la cartouche LaunchBox de Pet Hospitals était
 *     jetée comme d'un autre produit.
 */
export const ENRICHMENT_REVISION = 2;

/** Fiche produite par des règles plus anciennes que celles du code. */
export function isEnrichmentRevisionStale(
  revision: number | null | undefined,
): boolean {
  return revision == null || revision < ENRICHMENT_REVISION;
}
