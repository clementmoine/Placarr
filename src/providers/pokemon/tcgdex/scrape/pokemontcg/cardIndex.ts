/**
 * Index des cartes anglaises de pokemontcg.io →
 * `data/pokemon/sources/pokemontcg-card-index.en.json`.
 *
 * Le jeu de données de l'API est public sur GitHub
 * (`PokemonTCG/pokemon-tcg-data`) : un fichier de sets, puis un fichier par
 * set avec numéro, titre et adresse du scan. Il se lit sans clé ni quota.
 *
 * Il nourrit le crosswalk partagé (ADR-029) : un set est rattaché par ses
 * cartes, jamais par son code (`sm3.5` chez TCGdex, `sm35` ici).
 */
import { existsSync } from "node:fs";

import { runWithConcurrency } from "@/lib/async";
import { readJsonFile, writeJsonFile } from "@/lib/fs/jsonFile";
import { httpGet } from "@/lib/http/httpClient";
import { softRetryNull } from "@/lib/http/softRetry";
import { pokemonSyncedSourcePath } from "@/providers/pokemon/syncedSources";
import type {
  CrosswalkSourceCard,
  CrosswalkSourceSet,
} from "@/providers/shared/setCrosswalk/learnSetCrosswalk";

export const POKEMONTCG_DATA_BASE =
  "https://raw.githubusercontent.com/PokemonTCG/pokemon-tcg-data/master";
export const POKEMONTCG_SETS_URL = `${POKEMONTCG_DATA_BASE}/sets/en.json`;
export const POKEMONTCG_CARD_INDEX_FILE = "pokemontcg-card-index.en.json";

/** Un set relu au-delà de cet âge (les promos en cours grossissent). */
const DEFAULT_MAX_AGE_DAYS = 30;

export function pokemontcgSetCardsUrl(setId: string): string {
  return `${POKEMONTCG_DATA_BASE}/cards/en/${encodeURIComponent(setId)}.json`;
}

export type PokemontcgSetEntry = {
  code: string;
  name: string | null;
  ptcgoCode: string | null;
  total: number | null;
  url: string;
  observedAt: string;
  /** `key` = adresse du scan haute définition. */
  cards: CrosswalkSourceCard[];
};

export type PokemontcgCardIndex = {
  version: 1;
  source: "pokemontcg";
  lang: "en";
  indexUrl: string;
  observedAt: string;
  sets: PokemontcgSetEntry[];
};

type RawSet = {
  id?: string;
  name?: string;
  ptcgoCode?: string;
  total?: number;
};
type RawCard = {
  number?: string;
  name?: string;
  images?: { large?: string; small?: string };
};

export type FetchJson = (url: string) => Promise<unknown>;

async function defaultFetchJson(url: string): Promise<unknown> {
  return softRetryNull(
    async () =>
      (await httpGet<unknown>(url, { responseType: "json", timeout: 40_000 }))
        .data ?? null,
  );
}

function parseCards(raw: unknown): CrosswalkSourceCard[] {
  if (!Array.isArray(raw)) return [];
  const cards: CrosswalkSourceCard[] = [];
  for (const card of raw as RawCard[]) {
    const number = card?.number?.trim();
    const title = card?.name?.trim();
    const key = (card?.images?.large ?? card?.images?.small)?.trim();
    if (!number || !title || !key) continue;
    cards.push({ number, title, key });
  }
  return cards;
}

export function readPokemontcgCardIndex(): PokemontcgCardIndex | null {
  const file = pokemonSyncedSourcePath(POKEMONTCG_CARD_INDEX_FILE);
  if (!existsSync(file)) return null;
  try {
    const parsed = readJsonFile<PokemontcgCardIndex>(file);
    return parsed?.version === 1 && Array.isArray(parsed.sets) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Relit la liste des sets, puis chaque set nouveau, agrandi ou plus vieux que
 * `maxAgeDays`. Un set en échec garde sa version précédente ; une liste
 * injoignable rend l'index précédent tel quel.
 */
export async function refreshPokemontcgCardIndex(
  opts: { fetchJson?: FetchJson; maxAgeDays?: number; now?: Date } = {},
): Promise<PokemontcgCardIndex | null> {
  const fetchJson = opts.fetchJson ?? defaultFetchJson;
  const now = opts.now ?? new Date();
  const maxAgeMs = (opts.maxAgeDays ?? DEFAULT_MAX_AGE_DAYS) * 86_400_000;
  const previous = readPokemontcgCardIndex();
  const previousByCode = new Map(
    (previous?.sets ?? []).map((set) => [set.code, set]),
  );

  const listed = await fetchJson(POKEMONTCG_SETS_URL);
  if (!Array.isArray(listed) || listed.length === 0) return previous;

  const entries = await runWithConcurrency(
    listed as RawSet[],
    4,
    async (raw): Promise<PokemontcgSetEntry | null> => {
      const code = raw?.id?.trim();
      if (!code) return null;
      const old = previousByCode.get(code) ?? null;
      const total = raw.total ?? null;
      if (
        old &&
        old.total === total &&
        now.getTime() - Date.parse(old.observedAt) < maxAgeMs
      ) {
        return old;
      }
      const url = pokemontcgSetCardsUrl(code);
      const cards = parseCards(await fetchJson(url));
      if (cards.length === 0) return old;
      return {
        code,
        name: raw.name?.trim() || null,
        ptcgoCode: raw.ptcgoCode?.trim() || null,
        total,
        url,
        observedAt: now.toISOString(),
        cards,
      };
    },
  );

  const index: PokemontcgCardIndex = {
    version: 1,
    source: "pokemontcg",
    lang: "en",
    indexUrl: POKEMONTCG_SETS_URL,
    observedAt: now.toISOString(),
    sets: entries.filter((entry) => entry != null),
  };
  writeJsonFile(pokemonSyncedSourcePath(POKEMONTCG_CARD_INDEX_FILE), index);
  return index;
}

export function pokemontcgCrosswalkSourceSets(
  index: Pick<PokemontcgCardIndex, "sets">,
): CrosswalkSourceSet[] {
  return index.sets.map((set) => ({
    code: set.code,
    name: set.name,
    aliases: set.ptcgoCode ? [set.ptcgoCode] : [],
    url: set.url,
    cards: set.cards,
  }));
}
