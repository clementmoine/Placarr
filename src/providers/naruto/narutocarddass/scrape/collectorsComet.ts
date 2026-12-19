import { existsSync } from "node:fs";
import path from "node:path";
import { sleep } from "@/lib/async";
import { readJsonFile, writeJsonFile } from "@/lib/fs/jsonFile";
import { httpGet } from "@/lib/http/httpClient";
import { SAFARI_USER_AGENT } from "@/lib/http/userAgents";
import { NarutoPrintRow, NarutoTitleRow } from "../indexStore";
import {
  type CollectorsCometCard,
  mergeCollectorsCometIntoIndex,
  parseCollectorsCometProduct,
} from "../parse/collectorsComet";
import { packRoot, rawLog } from "./common";
import { readNarutoCarddassSyncedSource } from "../syncedSources";

const ledger = readNarutoCarddassSyncedSource("collectors-comet.json");

// ─── scrapeCollectorsCometTitles ──────────────────────────────────────────────────────────
/**
 * Bandai USA CCG titles from collectorscomet.com ui-api.
 * Staging ledger only — no faces, no marketplace listings crawl.
 */

export const NARUTO_STAGING_COLLECTORS_COMET = path.join(
  "staging",
  "collectors-comet",
);
const collectorsCometTitles_DEFAULT_DELAY_MS = 120;
type CometEdition = { id: string; name: string };
type CometProduct = { name: string; number: string };

export function collectorsCometLedgerPath(packDir?: string): string {
  return path.join(
    packDir ?? packRoot(),
    NARUTO_STAGING_COLLECTORS_COMET,
    "cards.json",
  );
}

export function loadCollectorsCometLedger(
  packDir?: string,
): CollectorsCometCard[] {
  const file = collectorsCometLedgerPath(packDir);
  if (!existsSync(file)) return [];
  try {
    const raw = readJsonFile<{ cards?: unknown }>(file);
    if (!Array.isArray(raw.cards)) return [];
    return raw.cards.filter((row): row is CollectorsCometCard => {
      if (!row || typeof row !== "object") return false;
      const card = row as CollectorsCometCard;
      return (
        typeof card.number === "string" &&
        typeof card.name === "string" &&
        typeof card.setCode === "string" &&
        typeof card.printedRef === "string"
      );
    });
  } catch {
    return [];
  }
}

export function mergeCollectorsCometLedgerIntoIndex(input: {
  prints: NarutoPrintRow[];
  titles: NarutoTitleRow[];
  packDir?: string;
}) {
  return mergeCollectorsCometIntoIndex({
    prints: input.prints,
    titles: input.titles,
    cards: loadCollectorsCometLedger(input.packDir),
  });
}

export type ScrapeCollectorsCometOptions = {
  force?: boolean;
  delayMs?: number;
  root?: string;
};

async function fetchJson<T>(url: string): Promise<T> {
  const res = await httpGet<T>(url, {
    headers: { "User-Agent": SAFARI_USER_AGENT, Accept: "application/json" },
    timeout: 30000,
  });
  return res.data;
}

export async function scrapeCollectorsCometTitles(
  opts: ScrapeCollectorsCometOptions = {},
): Promise<{ written: number; editions: number }> {
  const packDir = opts.root ? packRoot(opts.root) : undefined;
  const dest = collectorsCometLedgerPath(packDir);
  if (!opts.force && existsSync(dest)) {
    const existing = loadCollectorsCometLedger(packDir);
    if (existing.length) {
      rawLog.info(
        `── collectorscomet titles : ${existing.length} déjà en staging`,
      );
      return { written: existing.length, editions: 0 };
    }
  }

  const delay = opts.delayMs ?? collectorsCometTitles_DEFAULT_DELAY_MS;
  const editions = await fetchJson<CometEdition[]>(ledger.urls.editions);
  const byNumber = new Map<string, CollectorsCometCard>();

  for (const edition of editions) {
    await sleep(delay);
    const products = await fetchJson<CometProduct[]>(
      `${ledger.urls.products}${edition.id}`,
    );
    for (const product of products) {
      const row = parseCollectorsCometProduct(product, edition.name);
      if (!row || byNumber.has(row.number)) continue;
      byNumber.set(row.number, row);
    }
  }

  const cards = [...byNumber.values()].sort((a, b) =>
    a.number.localeCompare(b.number, "en"),
  );
  writeJsonFile(dest, {
    source: ledger.source,
    generatedAt: new Date().toISOString(),
    cards,
  });
  rawLog.info(
    `── collectorscomet titles : ${cards.length} cartes (${editions.length} éditions)`,
  );
  return { written: cards.length, editions: editions.length };
}
