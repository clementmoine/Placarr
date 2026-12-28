/**
 * Crawl a dbscards site's card list into `data/<pack>/dbscards-<lang>.json`.
 *
 * One request per list page yields thirty cards with their real page URL, their
 * rarity-qualified code, their price with its thirty-day move where the site
 * quotes one, and both face URLs — see `tile`. That is most of what a card page
 * holds, at a thirtieth of the requests, which is why this pass exists at all:
 * the detail crawl is thousands of requests against a host that tarpits, and
 * this one is hundreds.
 *
 * Two sites run the same software — Masters on `www`, Fusion World on `fw` —
 * so the pack and the site are both arguments and nothing here knows which
 * game it is reading.
 *
 * Sequential, like every other scrape here: this host banned us for an evening
 * when a pass went parallel.
 */
import {
  existsSync,
  mkdirSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

import { httpGet } from "@/lib/http/httpClient";
import { foilPackDataDir } from "@/lib/runtimeData";

/** Re-crawl when the on-disk list is older than this (same idea as products TTL). */
export const DBSCARDS_LIST_MAX_AGE_MS = 12 * 60 * 60 * 1000;

import {
  DBSCARDS_SITES,
  dbscardsListPageUrl,
  parseDbscardsListPage,
  type DbscardsIndexEntry,
  type DbscardsSite,
} from "./list";
import { SAFARI_USER_AGENT } from "@/lib/http/userAgents";
import { readJsonFile } from "@/lib/fs/jsonFile";
import { isAbortError } from "@/lib/http/abort";
import { throwIfJobAborted } from "@/lib/http/jobAbort";
import { createLog } from "@/lib/log";
import { sleep } from "@/lib/async";

const rawLog = createLog();

/** Stop after this many consecutive pages yield nothing. */
const EMPTY_STREAK_STOP = 2;
const PAGE_TIMEOUT_MS = 60_000;
/** Between pages. Modest, but this host has form. */
const DEFAULT_DELAY_MS = 300;

export function dbscardsIndexPath(packId: string, lang = "fr"): string {
  return path.join(
    foilPackDataDir(packId),
    `dbscards-${lang.toLowerCase()}.json`,
  );
}

/**
 * Pokémon paper faces from pkmcards.fr use the same crawl, different basename —
 * `dbscards-fr.json` next to Live data would read as Masters residue.
 */
export function pkmcardsIndexPath(lang = "fr"): string {
  return path.join(
    foilPackDataDir("pokemon"),
    `pkmcards-${lang.toLowerCase()}.json`,
  );
}

/** Card-list site row for pkmcards.fr (same tile markup as dbscards). */
export const PKMCARDS_CARD_SITE: DbscardsSite = {
  id: "pkmcards",
  origin: "https://www.pkmcards.fr",
  lists: {
    fr: "/cards/liste-cartes-francaises",
  },
};

/** Yu-Gi-Oh! FR faces / prices from ygocards.fr (same tile markup). */
export const YGOCARDS_CARD_SITE: DbscardsSite = {
  id: "ygocards",
  origin: "https://www.ygocards.fr",
  lists: {
    fr: "/cards/liste-cartes-francaises",
  },
};

/** Magic FR faces / prices from mtgcards.fr (same tile markup). */
export const MTGCARDS_CARD_SITE: DbscardsSite = {
  id: "mtgcards",
  origin: "https://www.mtgcards.fr",
  lists: {
    fr: "/cards/liste-cartes-francaises",
  },
};

export function ygocardsIndexPath(lang = "fr"): string {
  return path.join(
    foilPackDataDir("yugioh"),
    `ygocards-${lang.toLowerCase()}.json`,
  );
}

export function mtgcardsIndexPath(lang = "fr"): string {
  return path.join(
    foilPackDataDir("mtg"),
    `mtgcards-${lang.toLowerCase()}.json`,
  );
}

export function opecardsIndexPath(lang = "fr"): string {
  return path.join(
    foilPackDataDir("onepiece"),
    `opecards-${lang.toLowerCase()}.json`,
  );
}

/** Card-list dump for lorcards.fr (Lorcana — same tile markup). */
export function lorcardsIndexPath(lang = "fr"): string {
  return path.join(
    foilPackDataDir("lorcana"),
    `lorcards-${lang.toLowerCase()}.json`,
  );
}

/** Card-list site row for opecards.fr (OPTCG — same tile markup). */
export const OPECARDS_CARD_SITE: DbscardsSite = {
  id: "opecards",
  origin: "https://www.opecards.fr",
  lists: {
    fr: "/cards/liste-cartes-francaises",
  },
};

/** Card-list site row for lorcards.fr. */
export const LORCARDS_CARD_SITE: DbscardsSite = {
  id: "lorcards",
  origin: "https://www.lorcards.fr",
  lists: {
    fr: "/cards/liste-cartes-francaises",
    en: "/cards/liste-cartes-anglaises",
  },
};

export type ScrapeDbscardsIndexResult = {
  lang: string;
  cards: number;
  pages: number;
  /** How many carried a price — Fusion World quotes none at all. */
  priced: number;
  /** How many carried a verso, i.e. Leaders. */
  withBack: number;
  file: string;
  /** The site broke off: the cards already known were kept. */
  incomplete?: boolean;
};

/** Past the last page some sites answer 404: that is an end, not an outage. */
export function isMissingPage(error: unknown): boolean {
  const status = (error as { response?: { status?: number } })?.response
    ?.status;
  return status === 404;
}

function knownEntries(file: string): DbscardsIndexEntry[] {
  try {
    const entries = readJsonFile<DbscardsIndexEntry[]>(file);
    return Array.isArray(entries) ? entries : [];
  } catch {
    return [];
  }
}

export async function scrapeDbscardsIndex(opts: {
  /** Where the file lands, e.g. `dragonball/cg` or `dragonball/fw`. */
  packId: string;
  /** Which locale's list to read. Each site publishes one per language. */
  lang?: string;
  site?: DbscardsSite;
  maxPages?: number;
  delayMs?: number;
  /** Full path override (e.g. `pkmcards-fr.json` for Pokémon). */
  indexPath?: string;
  /** Bypass the on-disk freshness skip. */
  force?: boolean;
  /** Override {@link DBSCARDS_LIST_MAX_AGE_MS}. */
  maxAgeMs?: number;
  onProgress?: (page: number, total: number) => void;
}): Promise<ScrapeDbscardsIndexResult> {
  const site = opts.site ?? DBSCARDS_SITES.masters;
  const lang = (opts.lang ?? "fr").toLowerCase();
  const maxPages = opts.maxPages ?? 400;
  const delayMs = opts.delayMs ?? DEFAULT_DELAY_MS;
  const file = opts.indexPath ?? dbscardsIndexPath(opts.packId, lang);
  const maxAgeMs = opts.maxAgeMs ?? DBSCARDS_LIST_MAX_AGE_MS;

  if (!opts.force && existsSync(file)) {
    try {
      const st = statSync(file);
      const ageMs = Date.now() - st.mtimeMs;
      if (ageMs >= 0 && ageMs < maxAgeMs) {
        const entries = readJsonFile<DbscardsIndexEntry[]>(file);
        if (Array.isArray(entries) && entries.length > 0) {
          return {
            lang,
            cards: entries.length,
            pages: 0,
            priced: entries.filter((entry) => entry.price != null).length,
            withBack: entries.filter((entry) => entry.imageBack).length,
            file,
          };
        }
      }
    } catch {
      // Fall through to a full crawl.
    }
  }

  const all = new Map<string, DbscardsIndexEntry>();
  let empty = 0;
  let failed = 0;
  let lastPage = 0;

  for (let page = 1; page <= maxPages && empty < EMPTY_STREAK_STOP; page++) {
    if (page > 1 && delayMs > 0) await sleep(delayMs);
    let rows: DbscardsIndexEntry[] = [];
    try {
      /*
        Through the shared client, not bare `fetch`: it carries the ambient job
        abort signal, so cancelling this crawl from the admin actually closes
        its sockets instead of leaving a worker slot held until timeout.
      */
      const res = await httpGet<string>(dbscardsListPageUrl(page, lang, site), {
        headers: { "User-Agent": SAFARI_USER_AGENT },
        responseType: "text",
        timeout: PAGE_TIMEOUT_MS,
        validateStatus: (status) => status === 200,
      });
      rows = parseDbscardsListPage(
        typeof res.data === "string" ? res.data : String(res.data),
      );
    } catch (error) {
      throwIfJobAborted();
      if (isAbortError(error)) throw error;
      // A page that fails is not the end of the list — only a run of empties is.
      if (!isMissingPage(error)) failed += 1;
      empty += 1;
      continue;
    }
    if (rows.length === 0) {
      empty += 1;
      continue;
    }
    empty = 0;
    lastPage = page;
    for (const row of rows) all.set(row.slug, row);
    opts.onProgress?.(page, all.size);
  }

  /*
    An outage must not shorten the list: on 2026-12-27 two dropped connections
    cut Masters from 7,765 French cards to 5,457 and emptied the English file.
    What was read updates what was known, and the file stays due.
  */
  const incomplete = failed > 0;
  if (incomplete) {
    const known = knownEntries(file);
    for (const row of known) if (!all.has(row.slug)) all.set(row.slug, row);
    rawLog.warn(
      `   ${site.id} ${lang} — ${failed} page(s) en panne : liste incomplète, ${known.length} cartes connues gardées, à relire`,
    );
  }
  const entries = [...all.values()];
  if (entries.length > 0 || !incomplete) {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify(entries, null, 1)}\n`, "utf8");
    if (incomplete) {
      const due = new Date(Date.now() - 2 * maxAgeMs);
      utimesSync(file, due, due);
    }
  }
  return {
    lang,
    cards: entries.length,
    pages: lastPage,
    priced: entries.filter((entry) => entry.price != null).length,
    withBack: entries.filter((entry) => entry.imageBack).length,
    file,
    ...(incomplete ? { incomplete } : {}),
  };
}
