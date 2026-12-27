/**
 * Decks officiels anglais (starters, decks à thème) avec leurs quantités,
 * publiés dans `PokemonTCG/pokemon-tcg-data` : un fichier par série.
 *
 * L'API du projet s'arrête le 2027-03-01 : la Sync garde une copie dans
 * `data/pokemon/sources/pokemontcg-decks.en.json`, qui reste valable si le dépôt
 * disparaît. Une série déjà relevée n'est jamais effacée par un échec.
 */
import { existsSync } from "node:fs";

import { runWithConcurrency } from "@/lib/async";
import { readJsonFile, writeJsonFile } from "@/lib/fs/jsonFile";
import { httpGet } from "@/lib/http/httpClient";
import { softRetryNull } from "@/lib/http/softRetry";
import { trimmedStringOrNumber } from "@/lib/shared/coerce";
import { pokemonSyncedSourcePath } from "@/providers/pokemon/syncedSources";

import {
  readPokemontcgCardIndex,
  POKEMONTCG_DATA_BASE,
  type FetchJson,
} from "./cardIndex";

const DECKS_FILE = "pokemontcg-decks.en.json";
/** Les fichiers ne bougent plus : un relevé par mois suffit. */
const MAX_AGE_MS = 30 * 86_400_000;

export type PokemontcgDeck = {
  id: string;
  name: string;
  /** Fichier de la série, à ouvrir pour vérifier. */
  url: string;
  /** `id` = série et numéro chez pokemontcg.io (`base1-47`). */
  cards: { id: string; count: number }[];
};
export type PokemontcgDeckLedger = {
  version: 1;
  observedAt: string;
  sets: Record<string, PokemontcgDeck[]>;
};

const deckUrl = (code: string) =>
  `${POKEMONTCG_DATA_BASE}/decks/en/${encodeURIComponent(code)}.json`;

export function readPokemontcgDecks(): PokemontcgDeckLedger | null {
  const file = pokemonSyncedSourcePath(DECKS_FILE);
  if (!existsSync(file)) return null;
  const ledger = readJsonFile<PokemontcgDeckLedger>(file);
  return ledger?.version === 1 ? ledger : null;
}

export function parsePokemontcgDecks(
  raw: unknown,
  url: string,
): PokemontcgDeck[] {
  if (!Array.isArray(raw)) return [];
  return (raw as Record<string, unknown>[]).flatMap((deck) => {
    const id = trimmedStringOrNumber(deck?.id);
    const name = trimmedStringOrNumber(deck?.name);
    const listed = Array.isArray(deck?.cards) ? deck.cards : [];
    const cards = (listed as Record<string, unknown>[]).flatMap((card) => {
      const cardId = trimmedStringOrNumber(card?.id);
      const count = Number(card?.count);
      return cardId && count > 0 ? [{ id: cardId, count }] : [];
    });
    return id && name && cards.length ? [{ id, name, url, cards }] : [];
  });
}

const fetchDeckFile: FetchJson = (url) =>
  softRetryNull(
    async () =>
      (await httpGet<unknown>(url, { responseType: "json", timeout: 40_000 }))
        .data ?? null,
  );

/** Rend le nombre de decks connus après la lecture. */
export async function syncPokemontcgDecks(
  opts: { fetchJson?: FetchJson; codes?: readonly string[]; now?: Date } = {},
): Promise<number> {
  const now = opts.now ?? new Date();
  const previous = readPokemontcgDecks();
  const count = (ledger: PokemontcgDeckLedger | null) =>
    Object.values(ledger?.sets ?? {}).flat().length;
  const age = now.getTime() - Date.parse(previous?.observedAt ?? "");
  if (previous && count(previous) > 0 && age < MAX_AGE_MS) {
    return count(previous);
  }
  const load = opts.fetchJson ?? fetchDeckFile;
  const codes =
    opts.codes ?? readPokemontcgCardIndex()?.sets.map((set) => set.code) ?? [];
  const sets: PokemontcgDeckLedger["sets"] = { ...previous?.sets };
  await runWithConcurrency(codes, 4, async (code) => {
    const url = deckUrl(code);
    const decks = parsePokemontcgDecks(await load(url), url);
    if (decks.length) sets[code] = decks;
  });
  const ledger: PokemontcgDeckLedger = {
    version: 1,
    observedAt: now.toISOString(),
    sets,
  };
  if (count(ledger) > 0) {
    writeJsonFile(pokemonSyncedSourcePath(DECKS_FILE), ledger);
  }
  return count(ledger);
}
