/**
 * Packs du hub Catalogue tels que les providers les ont annoncés
 * (`ProviderCatalogHooks.hubPacks`, ADR-050). Le core ne nomme aucun pack : il
 * garde ce qu'on lui annonce, trié par `hubOrder`.
 *
 * Module sans dépendance serveur, pour que le client lise la même liste :
 * - serveur : le registre des providers déclare sa source à son chargement ;
 *   elle n'est lue qu'au premier appel, une fois tous les modules évalués ;
 * - navigateur : la liste arrive du serveur (layout admin ou API) et passe
 *   par `announceCataloguePacks`.
 */
import { createLog } from "@/lib/log";
import type { CataloguePackInfo } from "@/types/cataloguePack";

const log = createLog("CatalogueHub");

let source: (() => readonly CataloguePackInfo[]) | null = null;
let announced: readonly CataloguePackInfo[] | null = null;
let warnedEmpty = false;

/** Un même id annoncé deux fois : le plus petit `hubOrder` gagne. */
function ordered(
  packs: readonly CataloguePackInfo[],
): readonly CataloguePackInfo[] {
  const byId = new Map<string, CataloguePackInfo>();
  for (const pack of [...packs].sort((a, b) => a.hubOrder - b.hubOrder)) {
    if (!byId.has(pack.id)) byId.set(pack.id, pack);
  }
  return [...byId.values()];
}

/** Côté serveur : d'où viennent les annonces (le registre des providers). */
export function registerCataloguePackSource(
  read: () => readonly CataloguePackInfo[],
): void {
  source = read;
  announced = null;
}

/** Côté navigateur : la liste reçue du serveur. */
export function announceCataloguePacks(
  packs: readonly CataloguePackInfo[],
): void {
  announced = ordered(packs);
}

export function hasAnnouncedCataloguePacks(): boolean {
  return announced != null || source != null;
}

export function announcedCataloguePacks(): readonly CataloguePackInfo[] {
  if (announced) return announced;
  if (source) {
    announced = ordered(source());
    return announced;
  }
  if (!warnedEmpty) {
    warnedEmpty = true;
    log.warn(
      "Hub Catalogue lu avant toute annonce : charger le registre des providers (serveur) ou recevoir la liste du serveur (navigateur).",
    );
  }
  return [];
}
