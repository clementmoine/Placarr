/**
 * Crochets serveur des packs du hub Catalogue, tels que les providers les
 * déclarent (`ProviderCatalogHooks.hubHooks`, ADR-050). Le core ne sait pas
 * quel pack a quel crochet : il rend ce qu'on lui a déclaré pour un pack.
 *
 * N'importe pas le registre : les modules d'admin qu'un provider peut
 * atteindre lisent ici sans créer de cycle. Le registre déclare sa source à
 * son chargement ; elle n'est lue qu'au premier appel.
 */
import type { CataloguePackServerHooks } from "@/types/cataloguePackHooks";

export type CataloguePackHooksEntry = {
  dataPack: string;
  hooks: CataloguePackServerHooks;
};

let source: (() => readonly CataloguePackHooksEntry[]) | null = null;
let byPack: Map<string, CataloguePackServerHooks> | null = null;

const NO_HOOKS: CataloguePackServerHooks = Object.freeze({});

export function registerCataloguePackHooksSource(
  read: () => readonly CataloguePackHooksEntry[],
): void {
  source = read;
  byPack = null;
}

/** Crochets déclarés pour ce pack ; plusieurs modules d'un même pack se cumulent. */
export function cataloguePackServerHooks(
  packId: string,
): CataloguePackServerHooks {
  if (!byPack) {
    if (!source) return NO_HOOKS;
    byPack = new Map();
    for (const entry of source()) {
      byPack.set(entry.dataPack, {
        ...byPack.get(entry.dataPack),
        ...entry.hooks,
      });
    }
  }
  return byPack.get(packId) ?? NO_HOOKS;
}
