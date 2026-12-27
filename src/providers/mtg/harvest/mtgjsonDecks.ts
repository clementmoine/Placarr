/**
 * Decks officiels Magic avec leurs quantités, publiés par MTGJSON (licence
 * MIT) : une liste, puis un fichier par deck. Un deck sorti ne change plus, il
 * n'est lu qu'une fois. Relevé : `data/mtg/sources/mtgjson-decks.json`.
 */
import { sleep } from "@/lib/async";
import { readJsonFileIfExists, writeJsonFile } from "@/lib/fs/jsonFile";
import { httpGet } from "@/lib/http/httpClient";
import { packSyncedSourcePath } from "@/lib/packPaths";

import { MTG_PACK_ID } from "../pack";

const API = "https://mtgjson.com/api/v5";
/** Débit non publié par la source : deux fichiers par seconde au plus. */
const DELAY_MS = 500;
const SAVE_EVERY = 100;

/** Decks de jeux vidéo : aucune carte imprimée. */
const DIGITAL = /\b(MTGO|Arena|Shandalar|Historic Brawl)\b/i;
/** Produits que la source range avec les decks sans que ce soit un deck. */
const NOT_A_DECK =
  /Secret Lair|Jumpstart|Bundle Land|Toolkit|Box Set|Booster$|Promos|Addon|Halfdeck/i;
/** Le plus petit format vendu prêt à jouer (deck d'initiation). */
const MIN_DECK_SIZE = 30;

type DeckListEntry = {
  fileName: string;
  name: string;
  type: string;
  releaseDate?: string | null;
};
type RawDeckCard = {
  count?: number;
  identifiers?: { scryfallOracleId?: string };
};
type RawDeck = Partial<
  Record<"mainBoard" | "commander" | "sideBoard", RawDeckCard[]>
>;

export type MtgDeck = {
  file: string;
  name: string;
  type: string;
  releasedAt: string | null;
  observed: string;
  /** `[oracle_id, exemplaires]` ; vide pour une liste trop courte. */
  cards: [string, number][];
};
export type MtgDecksSource = { decks: MtgDeck[] };

const sourcePath = () =>
  packSyncedSourcePath(MTG_PACK_ID, "mtgjson-decks.json");
export const readMtgDecks = () =>
  readJsonFileIfExists<MtgDecksSource>(sourcePath());
export const mtgDeckUrl = (file: string) =>
  `${API}/decks/${encodeURIComponent(file)}.json`;

export const isPaperDeck = (entry: DeckListEntry) =>
  !DIGITAL.test(entry.type) && !NOT_A_DECK.test(entry.type);

/** Deck principal et commandant ; la réserve n'est pas dans le deck. */
export function deckQuantities(deck: RawDeck): [string, number][] {
  const quantities = new Map<string, number>();
  for (const card of [...(deck.commander ?? []), ...(deck.mainBoard ?? [])]) {
    const oracle = card.identifiers?.scryfallOracleId;
    const count = card.count ?? 0;
    if (!oracle || count <= 0) continue;
    quantities.set(oracle, (quantities.get(oracle) ?? 0) + count);
  }
  const size = [...quantities.values()].reduce((sum, count) => sum + count, 0);
  return size < MIN_DECK_SIZE ? [] : [...quantities];
}

export async function syncMtgDecks(
  opts: {
    signal?: AbortSignal;
    onProgress?: (done: number, total: number) => void;
  } = {},
): Promise<{ added: number; failed: number; total: number }> {
  const { signal } = opts;
  const list = await httpGet<{ data?: DeckListEntry[] }>(
    `${API}/DeckList.json`,
    { signal, timeout: 60_000 },
  );
  const today = new Date().toISOString().slice(0, 10);
  const known = readMtgDecks()?.decks ?? [];
  const seen = new Set(known.map((deck) => deck.file));
  const missing = (list.data?.data ?? []).filter(
    (entry) =>
      isPaperDeck(entry) &&
      !seen.has(entry.fileName) &&
      // La liste d'un deck annoncé peut encore changer.
      (entry.releaseDate ?? "") <= today,
  );
  const decks = [...known];
  const save = () => writeJsonFile(sourcePath(), { decks });
  let failed = 0;
  try {
    for (const [index, entry] of missing.entries()) {
      signal?.throwIfAborted();
      try {
        const response = await httpGet<{ data?: RawDeck }>(
          mtgDeckUrl(entry.fileName),
          { signal, timeout: 60_000 },
        );
        decks.push({
          file: entry.fileName,
          name: entry.name,
          type: entry.type,
          releasedAt: entry.releaseDate ?? null,
          observed: new Date().toISOString(),
          cards: deckQuantities(response.data?.data ?? {}),
        });
      } catch (error) {
        signal?.throwIfAborted();
        failed += 1;
        // Dix échecs sans une seule réussite : la source ne répond pas.
        if (failed >= 10 && decks.length === known.length) throw error;
      }
      if ((index + 1) % SAVE_EVERY === 0) {
        save();
        opts.onProgress?.(index + 1, missing.length);
      }
      await sleep(DELAY_MS, signal);
    }
  } finally {
    if (decks.length > known.length) save();
  }
  return {
    added: decks.length - known.length,
    failed,
    total: decks.filter((deck) => deck.cards.length).length,
  };
}
