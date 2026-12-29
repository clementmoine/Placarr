/**
 * Dernière réponse de CardNexus par set : `data/<pack>/sources/cardnexus-sealed.json`.
 *
 * L'étape `products` d'une Sync réécrit l'index du pack et y remet ces scellés
 * (`storedSealedProducts`) ; l'étape CardNexus, en fin de Sync, les met à jour.
 * Un set dont la requête échoue garde ici sa réponse précédente : une panne
 * n'est pas un catalogue vide.
 */
import { readJsonFile, writeJsonFile } from "@/lib/fs/jsonFile";
import { packSyncedSourcePath } from "@/lib/packPaths";
import {
  sealedProductKey,
  type SealedProductEntry,
} from "@/providers/shared/sealedProducts/indexFormat";

const STORE_FILE = "cardnexus-sealed.json";

/** Une reprise de Sync ne redemande pas ce qui vient d'être répondu. */
const FRESH_MS = 24 * 60 * 60 * 1000;

export type StoredSealedSet = {
  observedAt: string;
  products: SealedProductEntry[];
};

export type SealedStore = Record<string, StoredSealedSet>;

export function readSealedStore(packId: string): SealedStore {
  try {
    const stored = readJsonFile<{ sets?: SealedStore }>(
      packSyncedSourcePath(packId, STORE_FILE),
    );
    return stored?.sets ?? {};
  } catch {
    return {};
  }
}

export function writeSealedStore(packId: string, sets: SealedStore): void {
  writeJsonFile(packSyncedSourcePath(packId, STORE_FILE), { version: 1, sets });
}

/** Scellés relevés, par clé de produit. Tous les sets connus par défaut. */
export function storedSealedProducts(
  packId: string,
  store: SealedStore = readSealedStore(packId),
  setCodes: readonly string[] = Object.keys(store),
): Record<string, SealedProductEntry> {
  const products: Record<string, SealedProductEntry> = {};
  for (const setCode of setCodes) {
    for (const entry of store[setCode]?.products ?? []) {
      products[sealedProductKey(packId, entry.slug)] = entry;
    }
  }
  return products;
}

/** Sets à demander : jamais répondus d'abord, puis du plus ancien au plus récent. */
export function sealedSetsToAsk(
  setCodes: readonly string[],
  store: SealedStore,
  now: Date,
): string[] {
  const seenAt = (code: string) => Date.parse(store[code]?.observedAt ?? "");
  return setCodes
    .filter((code) => !(now.getTime() - seenAt(code) < FRESH_MS))
    .sort((a, b) => (seenAt(a) || 0) - (seenAt(b) || 0));
}
