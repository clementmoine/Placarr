/**
 * Dernière réponse de CardNexus par set : `data/<pack>/sources/cardnexus-sealed.json`.
 *
 * L'étape `products` d'une Sync réécrit l'index du pack sans CardNexus, qui
 * doit donc rendre tous ses scellés à chaque fois. Un set dont la requête
 * échoue garde ici sa réponse précédente : une panne n'est pas un catalogue
 * vide.
 */
import { readJsonFile, writeJsonFile } from "@/lib/fs/jsonFile";
import { packSyncedSourcePath } from "@/lib/packPaths";
import type { SealedProductEntry } from "@/providers/shared/sealedProducts/indexFormat";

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
