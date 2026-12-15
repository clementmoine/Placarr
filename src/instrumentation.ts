/**
 * Amorçage du serveur Next. Le registre des providers est chargé dès le
 * démarrage : ce sont les modules qui s'annoncent au core (packs du hub
 * Catalogue, ADR-050), et une route ne doit pas pouvoir lire un hub vide
 * parce qu'elle n'aurait pas encore touché au registre.
 *
 * Next compile aussi ce fichier pour son runtime edge. Le test doit rester
 * écrit ainsi, en clair : c'est ce littéral que Next remplace à la
 * compilation pour écarter le registre (du code Node) du paquet edge.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("@/core/catalog/registry");
  }
}
