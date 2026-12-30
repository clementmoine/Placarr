import path from "node:path";

import { httpGet } from "@/lib/http/httpClient";
import { dataRoot } from "@/lib/runtimeData";

import { dbsFwCardFolder, loadDbsFwIndex } from "../indexStore";
import {
  dbsFwCardDetailUrl,
  parseDbsFwCardDetail,
  type DbsFwCardDetail,
} from "../parse/cardDetail";
import { SAFARI_USER_AGENT } from "@/lib/http/userAgents";
import { readJsonFile, writeJsonFile } from "@/lib/fs/jsonFile";
import { sleep } from "@/lib/async";
import { createLog } from "@/lib/log";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

export const DBS_FW_PACK_ID = "dragonball/fw";
export const DBS_FW_FACTS_FILE = "facts.json";
const DEFAULT_DELAY_MS = 400;
/** Dossier du site japonais, qui porte les cartes jamais sorties ailleurs. */
const JAPANESE_LOCALE = "jp";

export type DbsFwFactsFile = {
  version: 1;
  source: string;
  locale: string;
  capturedAt: string;
  count: number;
  /** Keyed by printed number (`ST01-001`). */
  cards: Record<string, DbsFwCardDetail>;
};

export type ScrapeDbsFwDetailsOptions = {
  root?: string;
  locale?: string;
  delayMs?: number;
  /** Parallel detail GETs (default 1). Keep modest vs Bandai. */
  concurrency?: number;
  /** Stop after this many cards — for a first proving pass. */
  limit?: number;
  /** Re-fetch numbers already in the facts file. */
  force?: boolean;
  /** Persist facts.json every N successful fetches (0 = only at end). */
  checkpointEvery?: number;
};

function packRoot(root?: string): string {
  return path.join(root ?? dataRoot(), DBS_FW_PACK_ID);
}

export function dbsFwFactsPath(root?: string): string {
  return path.join(packRoot(root), DBS_FW_FACTS_FILE);
}

export function loadDbsFwFacts(root?: string): DbsFwFactsFile | null {
  try {
    const raw = readJsonFile<DbsFwFactsFile>(dbsFwFactsPath(root));
    return raw?.version === 1 && raw.cards ? raw : null;
  } catch {
    return null;
  }
}

async function fetchDetail(
  url: string,
  delayMs: number,
): Promise<string | null> {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const res = await httpGet<string>(url, {
        headers: {
          "User-Agent": SAFARI_USER_AGENT,
          Accept: "text/html,*/*",
          Referer: "https://www.dbs-cardgame.com/fw/en/cardlist/",
        },
        responseType: "text",
        timeout: 20_000,
        validateStatus: (status) => status === 200,
      });
      return typeof res.data === "string" ? res.data : "";
    } catch {
      if (attempt === 3) return null;
      await sleep(Math.max(delayMs, 500) * attempt * 2);
    }
  }
  return null;
}

function writeFactsFile(
  dest: string,
  locale: string,
  cards: Record<string, DbsFwCardDetail>,
): DbsFwFactsFile {
  const file: DbsFwFactsFile = {
    version: 1,
    source: "https://www.dbs-cardgame.com/fw/<locale>/cardlist/detail.php",
    locale,
    capturedAt: new Date().toISOString(),
    count: Object.keys(cards).length,
    cards,
  };
  writeJsonFile(dest, file);
  return file;
}

export async function scrapeDbsFwCardDetails(
  opts: ScrapeDbsFwDetailsOptions = {},
): Promise<{ listed: number; fetched: number; failed: number; file: string }> {
  const root = packRoot(opts.root);
  const locale = opts.locale ?? "en";
  const delayMs = opts.delayMs ?? DEFAULT_DELAY_MS;
  const concurrency = Math.max(1, Math.min(8, opts.concurrency ?? 1));
  const checkpointEvery = opts.checkpointEvery ?? 50;
  const loaded = loadDbsFwIndex();
  if (!loaded?.prints.length) {
    throw new Error(`catalog.sqlite absent ou vide: ${root}`);
  }
  let numbers = [
    ...new Set(
      loaded.prints.map((p) =>
        `${p.setCode}-${dbsFwCardFolder(p)}`
          .replace(/-p\d+$/i, "")
          .toUpperCase(),
      ),
    ),
  ].sort((a, b) => a.localeCompare(b));

  const held = opts.force ? null : loadDbsFwFacts(opts.root);
  const cards: Record<string, DbsFwCardDetail> = { ...(held?.cards ?? {}) };
  // Une fiche tenue en japonais est redemandée : l'anglaise a pu paraître.
  if (held) {
    numbers = numbers.filter((n) => !cards[n] || cards[n].lang === "ja");
  }
  if (opts.limit && opts.limit > 0) numbers = numbers.slice(0, opts.limit);

  const dest = dbsFwFactsPath(opts.root);
  rawLog.info(
    `── FW détails → ${DBS_FW_FACTS_FILE} (${numbers.length} fiches à lire, ${Object.keys(cards).length} déjà tenues, ×${concurrency})`,
  );

  let fetched = 0;
  let failed = 0;
  let cursor = 0;

  const workers = Array.from({ length: concurrency }, async (_, worker) => {
    if (delayMs > 0 && worker > 0) {
      await sleep((delayMs / concurrency) * worker);
    }
    while (true) {
      const index = cursor;
      cursor += 1;
      if (index >= numbers.length) return;
      const number = numbers[index]!;
      if (delayMs > 0) await sleep(delayMs);
      const html = await fetchDetail(
        dbsFwCardDetailUrl(number, locale),
        delayMs,
      );
      let card = html ? parseDbsFwCardDetail(html) : null;
      // Réponse vide, et non panne : la carte n'a pas de fiche dans ce site.
      if (!card && html && locale !== JAPANESE_LOCALE) {
        if (cards[number]) continue;
        if (delayMs > 0) await sleep(delayMs);
        const japanese = await fetchDetail(
          dbsFwCardDetailUrl(number, JAPANESE_LOCALE),
          delayMs,
        );
        card = japanese ? parseDbsFwCardDetail(japanese) : null;
      }
      if (!card) {
        failed += 1;
        continue;
      }
      cards[number] = card;
      fetched += 1;
      if (fetched % 50 === 0) {
        rawLog.info(`   FW ${fetched}/${numbers.length} fiches…`);
      }
      if (checkpointEvery > 0 && fetched % checkpointEvery === 0) {
        writeFactsFile(dest, locale, cards);
      }
    }
  });
  await Promise.all(workers);

  const file = writeFactsFile(dest, locale, cards);
  rawLog.info(
    JSON.stringify({
      dbsFwDetails: true,
      listed: numbers.length,
      fetched,
      failed,
      total: file.count,
    }),
  );
  return { listed: numbers.length, fetched, failed, file: dest };
}
