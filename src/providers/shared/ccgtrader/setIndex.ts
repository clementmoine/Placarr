/**
 * Index des sets CCG Trader rangé dans `pack_documents` à la Sync : nom,
 * date de sortie et série par code de set du pack. Source secondaire : elle
 * comble les noms et les dates que les sources principales n'ont pas, et
 * garde la liste des sets qu'elle connaît sans correspondance dans le
 * catalogue (contrôle croisé, visible dans le journal de la Sync).
 *
 * Reste aveugle aux packs : chaque pack dit comment un set CCG Trader
 * devient l'un de ses codes (`codeOf`).
 */
import { createTtlCache } from "@/lib/cache";
import { createLog } from "@/lib/log";
import { isoDayNumber, parseReleaseDate } from "@/lib/text/dates";
import {
  readPackDocument,
  writePackDocument,
} from "@/providers/shared/sealedProducts/productsSqlite";
import { readJsonFileIfExists } from "@/lib/fs/jsonFile";

import type { CcgtraderSetRow } from "./fetchGame";
import {
  ccgtraderSetsLedgerReadPath,
  harvestCcgtraderSets,
  type CcgtraderSetsLedger,
} from "./harvestSets";

const log = createLog("CCG Trader");

export const CCGTRADER_SET_INDEX_DOC_KEY = "ccgtrader-set-index";

type CcgtraderSetInfo = {
  name: string;
  releaseDate: string | null;
  series: string | null;
};

export type CcgtraderSetIndexDoc = {
  version: 1;
  observed: string;
  /** Page du jeu sur CCG Trader (liste des sets). */
  source: string;
  /** Code de set du pack, en minuscules → nom, date, série. */
  byCode: Record<string, CcgtraderSetInfo>;
  /** Sets publiés chez CCG Trader sans code dans le catalogue du pack. */
  unmatched: string[];
};

type DbOpts = { dbPath?: string };

/** Le nom sans le code entre crochets que CCG Trader y ajoute (« … [BT1] »). */
function displayName(name: string): string {
  return name.replace(/\s*\[[A-Za-z0-9-]+\]\s*$/, "").trim() || name.trim();
}

export function ccgtraderSetIndexFromLedger(
  ledger: CcgtraderSetsLedger,
  codeOf: (set: CcgtraderSetRow) => string | null,
): CcgtraderSetIndexDoc {
  const byCode: Record<string, CcgtraderSetInfo> = {};
  const unmatched: string[] = [];
  for (const set of ledger.sets) {
    if (set.status && set.status !== "published") continue;
    const name = set.name?.trim();
    if (!name) continue;
    const code = codeOf(set)?.trim().toLowerCase();
    if (!code) {
      unmatched.push(name);
      continue;
    }
    byCode[code] = {
      name: displayName(name),
      releaseDate: parseReleaseDate(set.releaseDate) ?? null,
      series: set.seriesName?.trim() || null,
    };
  }
  return {
    version: 1,
    observed: ledger.observed,
    source: ledger.source,
    byCode,
    unmatched,
  };
}

const docCache = createTtlCache<CcgtraderSetIndexDoc | null>({
  ttlMs: 60_000,
  max: 32,
});

function cacheKey(packId: string, opts?: DbOpts): string {
  return `${packId}\u0000${opts?.dbPath ?? ""}`;
}

export function installCcgtraderSetIndex(
  packId: string,
  doc: CcgtraderSetIndexDoc,
  opts?: DbOpts,
): { codes: number; unmatched: number } {
  writePackDocument(packId, CCGTRADER_SET_INDEX_DOC_KEY, doc, opts);
  docCache.delete(cacheKey(packId, opts));
  return {
    codes: Object.keys(doc.byCode).length,
    unmatched: doc.unmatched.length,
  };
}

function readIndex(packId: string, opts?: DbOpts): CcgtraderSetIndexDoc | null {
  const key = cacheKey(packId, opts);
  const cached = docCache.get(key);
  if (cached !== undefined) return cached;
  const raw = readPackDocument<CcgtraderSetIndexDoc>(
    packId,
    CCGTRADER_SET_INDEX_DOC_KEY,
    opts,
  );
  const doc = raw?.version === 1 && raw.byCode ? raw : null;
  docCache.set(key, doc);
  return doc;
}

export function ccgtraderSetInfo(
  packId: string,
  setCode: string,
  opts?: DbOpts,
): CcgtraderSetInfo | null {
  const code = setCode.trim().toLowerCase();
  if (!code) return null;
  return readIndex(packId, opts)?.byCode[code] ?? null;
}

/** Jours depuis 1970 de la date de sortie : trie les sets du plus ancien. */
export function ccgtraderSetSortKey(
  packId: string,
  setCode: string,
  opts?: DbOpts,
): number | null {
  return isoDayNumber(ccgtraderSetInfo(packId, setCode, opts)?.releaseDate);
}

/**
 * `codeOf` pour un pack dont les codes s'écrivent autrement que chez CCG
 * Trader (`BT01` / `bt1`, `DBS-SD01` / `sd01`) : les deux côtés passent par
 * la même normalisation, le code local est rendu tel quel.
 */
export function codeByNormalizedKey(
  localCodes: Iterable<string>,
  normalize: (code: string) => string,
): (code: string) => string | null {
  const byKey = new Map<string, string>();
  for (const code of localCodes) byKey.set(normalize(code), code);
  return (code) => byKey.get(normalize(code)) ?? null;
}

/**
 * Étape de Sync : moissonne les sets (registre disque si le site ne répond
 * pas), les range dans le catalogue du pack et journalise ce qui manque.
 */
export async function syncCcgtraderSetIndex(opts: {
  packId: string;
  urlTitle: string;
  codeOf: (set: CcgtraderSetRow) => string | null;
  signal?: AbortSignal;
  /** Sans réseau : le registre disque de la dernière collecte. */
  offline?: boolean;
}): Promise<{ codes: number; unmatched: number; fromDisk: boolean } | null> {
  let ledger: CcgtraderSetsLedger | null = null;
  let fromDisk = false;
  try {
    if (opts.offline) throw new Error("mode hors ligne");
    ledger = await harvestCcgtraderSets({
      packId: opts.packId,
      urlTitle: opts.urlTitle,
      signal: opts.signal,
    });
  } catch (error) {
    log.warn(
      `sets indisponibles (${error instanceof Error ? error.message : error}) — registre disque`,
    );
    ledger = readJsonFileIfExists<CcgtraderSetsLedger>(
      ccgtraderSetsLedgerReadPath(opts.packId),
    );
    fromDisk = true;
  }
  if (!ledger?.sets?.length) return null;
  const doc = ccgtraderSetIndexFromLedger(ledger, opts.codeOf);
  const installed = installCcgtraderSetIndex(opts.packId, doc);
  log.info(
    `${ledger.sets.length} sets, ${installed.codes} reliés au catalogue → pack_documents`,
  );
  if (doc.unmatched.length) {
    log.info(
      `sets connus de CCG Trader absents du catalogue (${doc.unmatched.length}) : ${doc.unmatched.slice(0, 20).join(", ")}${doc.unmatched.length > 20 ? "…" : ""}`,
    );
  }
  return { ...installed, fromDisk };
}
