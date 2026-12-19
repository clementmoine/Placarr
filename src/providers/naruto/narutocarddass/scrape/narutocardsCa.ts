import { existsSync } from "node:fs";
import path from "node:path";
import { sleep } from "@/lib/async";
import { readJsonFile, writeJsonFile } from "@/lib/fs/jsonFile";
import { httpGet } from "@/lib/http/httpClient";
import { SAFARI_USER_AGENT } from "@/lib/http/userAgents";
import { NarutoPrintRow, NarutoTitleRow } from "../indexStore";
import { parseEnCcgPrintedRef } from "../parse/bandai";
import {
  type NarutoCardsCaCard,
  mergeNarutoCardsCaIntoIndex,
  narutoCardsCaSetsToScrape,
  parseNarutoCardsCaSetHtml,
} from "../parse/narutocardsCa";
import { packRoot, rawLog } from "./common";

// ─── scrapeNarutoCardsCa ──────────────────────────────────────────────────────────
/**
 * Bandai CCG titles from narutocards.ca set pages.
 * Staging hinokunianJp only — no faces, no Kayou, no set 29.
 */

export const NARUTO_STAGING_NARUTOCARDS_CA = path.join(
  "staging",
  "narutocards-ca",
);
const narutoCardsCa_ORIGIN = "https://www.narutocards.ca";
const narutoCardsCa_DEFAULT_DELAY_MS = 250;

export function narutoCardsCaLedgerPath(packDir?: string): string {
  return path.join(
    packDir ?? packRoot(),
    NARUTO_STAGING_NARUTOCARDS_CA,
    "cards.json",
  );
}

export function loadNarutoCardsCaLedger(packDir?: string): NarutoCardsCaCard[] {
  const file = narutoCardsCaLedgerPath(packDir);
  if (!existsSync(file)) return [];
  try {
    const raw = readJsonFile<{ cards?: unknown }>(file);
    if (!Array.isArray(raw.cards)) return [];
    return raw.cards
      .filter((row): row is NarutoCardsCaCard => {
        if (!row || typeof row !== "object") return false;
        const card = row as NarutoCardsCaCard;
        return (
          typeof card.number === "string" &&
          typeof card.name === "string" &&
          typeof card.setCode === "string"
        );
      })
      .map((row) => {
        /*
Le cache peut dater d'avant la convention PR-US → prus : il stocke
alors `pr006-us` là où le parseur produit `prus006`. Le `printedRef`
est l'autorité — le numéro stocké n'en est que la dérivation.
*/
        if (typeof row.printedRef !== "string") return row;
        const parsed = parseEnCcgPrintedRef(row.printedRef);
        if (!parsed?.number || parsed.number === row.number) return row;
        return {
          ...row,
          number: parsed.number,
          usExclusive: parsed.usExclusive,
        };
      });
  } catch {
    return [];
  }
}
export function mergeNarutoCardsCaLedgerIntoIndex(input: {
  prints: NarutoPrintRow[];
  titles: NarutoTitleRow[];
  packDir?: string;
}) {
  return mergeNarutoCardsCaIntoIndex({
    prints: input.prints,
    titles: input.titles,
    cards: loadNarutoCardsCaLedger(input.packDir),
  });
}

export type ScrapeNarutoCardsCaOptions = {
  force?: boolean;
  delayMs?: number;
  root?: string;
  limitSets?: number;
};

export async function scrapeNarutoCardsCaTitles(
  opts: ScrapeNarutoCardsCaOptions = {},
): Promise<{ written: number; sets: number }> {
  const packDir = opts.root ? packRoot(opts.root) : undefined;
  const dest = narutoCardsCaLedgerPath(packDir);
  if (!opts.force && existsSync(dest)) {
    const existing = loadNarutoCardsCaLedger(packDir);
    if (existing.length) {
      rawLog.info(
        `── narutocards.ca titles : ${existing.length} déjà en staging`,
      );
      return { written: existing.length, sets: 0 };
    }
  }
  const delay = opts.delayMs ?? narutoCardsCa_DEFAULT_DELAY_MS;
  const sets = narutoCardsCaSetsToScrape().slice(0, opts.limitSets);
  const byNumber = new Map<string, NarutoCardsCaCard>();

  for (const set of sets) {
    const url = `${narutoCardsCa_ORIGIN}/sets/bandai-ccg/${set.slug}`;
    try {
      const res = await httpGet<string>(url, {
        headers: { "User-Agent": SAFARI_USER_AGENT, Accept: "text/html" },
        responseType: "text",
        timeout: 25000,
        validateStatus: (status) => status === 200,
      });
      const html = typeof res.data === "string" ? res.data : "";
      for (const row of parseNarutoCardsCaSetHtml(html, set.setCode)) {
        if (!byNumber.has(row.number)) byNumber.set(row.number, row);
      }
    } catch {
      // Keep going — one dead set must not drop the rest.
    }
    rawLog.info(
      `   narutocards.ca ${set.setCode} → ${[...byNumber.values()].filter((c) => c.setCode === set.setCode).length} titres`,
    );
    await sleep(delay);
  }

  const cards = [...byNumber.values()].sort((a, b) =>
    a.number.localeCompare(b.number),
  );
  writeJsonFile(dest, {
    source: narutoCardsCa_ORIGIN,
    generatedAt: new Date().toISOString(),
    ingest: "titles",
    skip: ["kayou", "bandai-ccg-29"],
    cards,
  });
  rawLog.info(`── narutocards.ca titles : ${cards.length} écrits`);
  return { written: cards.length, sets: sets.length };
}
