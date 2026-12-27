/**
 * Decks de tournoi publiés par Limitless (API publique, sans clé ; doc :
 * https://docs.limitlesstcg.com/developer.html). Le service accorde 50 requêtes
 * par 5 minutes : la Sync en prend quelques-unes et complète au passage suivant.
 *
 * Relevé dans `data/pokemon/sources/limitless-decks.json`. Ni le nom affiché ni
 * le pays du joueur ne sont gardés ; son identifiant ne sert qu'au lien.
 */
import { existsSync } from "node:fs";

import { sleep } from "@/lib/async";
import { readJsonFile, writeJsonFile } from "@/lib/fs/jsonFile";
import { httpGet } from "@/lib/http/httpClient";
import { trimmedStringOrNumber } from "@/lib/shared/coerce";
import { pokemonSyncedSourcePath } from "@/providers/pokemon/syncedSources";

const ORIGIN = "https://play.limitlesstcg.com";
const LEDGER_FILE = "limitless-decks.json";
/** Un petit tournoi amical ne dit rien d'un deck. */
const MIN_PLAYERS = 100;
const TOP = 8;
const NEW_PER_SYNC = 30;
const KEPT = 100;
const DELAY_MS = 1_000;

export type LimitlessDeck = {
  placing: number;
  name: string;
  url: string;
  cards: { set: string; number: string; name: string; count: number }[];
};
export type LimitlessTournament = {
  id: string;
  name: string;
  date: string;
  format: string | null;
  players: number;
  observedAt: string;
  decks: LimitlessDeck[];
};
export type LimitlessDeckLedger = {
  version: 1;
  tournaments: LimitlessTournament[];
};
type Raw = Record<string, unknown>;

export function readLimitlessDecks(): LimitlessDeckLedger | null {
  const file = pokemonSyncedSourcePath(LEDGER_FILE);
  if (!existsSync(file)) return null;
  const ledger = readJsonFile<LimitlessDeckLedger>(file);
  return ledger?.version === 1 ? ledger : null;
}

export function parseLimitlessStandings(
  tournamentId: string,
  raw: unknown,
): LimitlessDeck[] {
  if (!Array.isArray(raw)) return [];
  return (raw as Raw[]).flatMap((row) => {
    const placing = Number(row.placing);
    const player = trimmedStringOrNumber(row.player);
    const name = trimmedStringOrNumber((row.deck as Raw | null)?.name);
    if (!(placing >= 1 && placing <= TOP) || !player || !name) return [];
    const cards = Object.values((row.decklist as Raw | null) ?? {})
      .flatMap((section) => (Array.isArray(section) ? (section as Raw[]) : []))
      .flatMap((card) => {
        const set = trimmedStringOrNumber(card.set);
        const number = trimmedStringOrNumber(card.number);
        const title = trimmedStringOrNumber(card.name);
        const count = Number(card.count);
        return set && number && title && count > 0
          ? [{ set, number, name: title, count }]
          : [];
      });
    const url = `${ORIGIN}/tournament/${tournamentId}/player/${encodeURIComponent(player)}/decklist`;
    return cards.length ? [{ placing, name, url, cards }] : [];
  });
}

const fetchJson = async (url: string, signal?: AbortSignal) =>
  (await httpGet<unknown>(url, { responseType: "json", signal })).data;

/** Rend le nombre de decks connus. Ce qui est relevé avant un échec est gardé. */
export async function syncLimitlessDecks(
  opts: {
    signal?: AbortSignal;
    fetchJson?: typeof fetchJson;
    delayMs?: number;
  } = {},
): Promise<number> {
  const load = opts.fetchJson ?? fetchJson;
  const listed = await load(
    `${ORIGIN}/api/tournaments?game=PTCG&limit=500`,
    opts.signal,
  );
  const known = new Map(
    readLimitlessDecks()?.tournaments.map((row) => [row.id, row]),
  );
  const fresh = (Array.isArray(listed) ? (listed as Raw[]) : [])
    .filter(
      (row) =>
        Number(row.players) >= MIN_PLAYERS &&
        typeof row.id === "string" &&
        !known.has(row.id),
    )
    .slice(0, NEW_PER_SYNC);
  try {
    for (const row of fresh) {
      const id = row.id as string;
      const standings = await load(
        `${ORIGIN}/api/tournaments/${id}/standings`,
        opts.signal,
      );
      known.set(id, {
        id,
        name: trimmedStringOrNumber(row.name) ?? id,
        date: trimmedStringOrNumber(row.date) ?? "",
        format: trimmedStringOrNumber(row.format),
        players: Number(row.players),
        observedAt: new Date().toISOString(),
        // Un tournoi sans liste est gardé vide : inutile de le redemander.
        decks: parseLimitlessStandings(id, standings),
      });
      await sleep(opts.delayMs ?? DELAY_MS, opts.signal);
    }
  } finally {
    if (known.size > 0) {
      writeJsonFile(pokemonSyncedSourcePath(LEDGER_FILE), {
        version: 1,
        tournaments: [...known.values()]
          .sort((a, b) => b.date.localeCompare(a.date))
          .slice(0, KEPT),
      } satisfies LimitlessDeckLedger);
    }
  }
  return [...known.values()].flatMap((row) => row.decks).length;
}
