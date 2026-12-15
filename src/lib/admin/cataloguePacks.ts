/**
 * Hub Catalogue, côté serveur. Charger le registre des providers d'abord :
 * c'est lui qui annonce les packs (`catalog.hubPacks`, ADR-050). Sans cet
 * import, un point d'entrée qui n'aurait pas encore touché au registre lirait
 * un hub vide.
 *
 * Le code navigateur importe `@/lib/admin/cataloguePackQueries` à la place :
 * il reçoit la liste du serveur et ne doit pas embarquer les providers.
 */
import "@/core/catalog/registry";

export * from "@/lib/admin/cataloguePackQueries";
