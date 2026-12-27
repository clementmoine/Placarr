/**
 * Harvest Coleka deals → synced price ledgers under `data/<pack>/`
 * (printKey-anchored). Attested rubrique maps stay in provider curated.
 *
 * One rubrique = one deals ajax call. Packs supply `resolvePrintKey`.
 */
import { existsSync } from "node:fs";

import { fetchColekaRubriqueDeals, type ColekaDealOffer } from "./deals";
import { readJsonFile, writeJsonFile } from "@/lib/fs/jsonFile";

export type ColekaPriceRow = {
  printKey: string | null;
  printed: string | null;
  colekaId: string;
  rubriqueId: string;
  refItem: string | null;
  title: string | null;
  quotationEuro: number | null;
  quotationCents: number | null;
  offerEuro: number | null;
  offerCents: number | null;
  shippingEuro: number | null;
  marketplace: string | null;
  observedAt: string | null;
  affiliatePath: string | null;
};

export type ColekaPriceLedger = {
  source: string;
  /** `coleka-deals` ici ; un autre récolteur au même format pose le sien. */
  sourceId: string;
  packId: string;
  fetchedAt: string;
  rubriques: {
    id: string;
    label: string;
    offerCount: number;
    uniqueItems: number;
    withQuotation: number;
    listedCount: number | null;
  }[];
  offerCount: number;
  uniqueItems: number;
  withQuotation: number;
  withPrintKey: number;
  cards: ColekaPriceRow[];
};

export type ColekaDealsRubriqueTarget = {
  rubriqueId: string;
  label: string;
  listedCount?: number | null;
  resolvePrintKey: (deal: ColekaDealOffer) => string | null;
  resolvePrinted?: (deal: ColekaDealOffer) => string | null;
};

export type HarvestColekaDealsOpts = {
  signal?: AbortSignal;
  lang?: string;
  nbs?: number;
  /** Forwarded to deals ajax (logged-in Coleka session). */
  cookie?: string;
};

export function colekaEuroToCents(euro: number | null): number | null {
  if (euro == null || !Number.isFinite(euro)) return null;
  return Math.round(euro * 100);
}

export function dealToColekaPriceRow(
  deal: ColekaDealOffer,
  resolve: Pick<
    ColekaDealsRubriqueTarget,
    "resolvePrintKey" | "resolvePrinted"
  >,
): ColekaPriceRow {
  return {
    printKey: resolve.resolvePrintKey(deal),
    printed: resolve.resolvePrinted?.(deal) ?? deal.refItem,
    colekaId: deal.colekaId,
    rubriqueId: deal.rubriqueId || "",
    refItem: deal.refItem,
    title: deal.title,
    quotationEuro: deal.quotationEuro,
    quotationCents: colekaEuroToCents(deal.quotationEuro),
    offerEuro: deal.offerEuro,
    offerCents: colekaEuroToCents(deal.offerEuro),
    shippingEuro: deal.shippingEuro,
    marketplace: deal.marketplace,
    observedAt: deal.observedAt,
    affiliatePath: deal.affiliatePath,
  };
}

/** Prefer row with quotation; else newer observedAt. */
function mergePriceRows(a: ColekaPriceRow, b: ColekaPriceRow): ColekaPriceRow {
  const aQ = a.quotationCents != null;
  const bQ = b.quotationCents != null;
  if (aQ !== bQ) return bQ ? b : a;
  const aTs = a.observedAt ?? "";
  const bTs = b.observedAt ?? "";
  return bTs >= aTs ? b : a;
}

export function mergeColekaPriceRows(rows: ColekaPriceRow[]): ColekaPriceRow[] {
  const byKey = new Map<string, ColekaPriceRow>();
  for (const row of rows) {
    const key =
      row.printKey?.trim() ||
      `id:${row.colekaId}` ||
      `ref:${row.refItem ?? ""}`;
    const prev = byKey.get(key);
    byKey.set(key, prev ? mergePriceRows(prev, row) : row);
  }
  return [...byKey.values()].sort((a, b) =>
    (a.printKey ?? a.printed ?? a.colekaId).localeCompare(
      b.printKey ?? b.printed ?? b.colekaId,
    ),
  );
}

/**
 * Récolte du jour complétée par les prix déjà connus : Coleka ne liste que les
 * objets qui ont une offre en ce moment, donc une absence n'efface rien. Chaque
 * ligne gardée conserve sa date (`observedAt`). Un objet relu suit son
 * rattachement du jour ; sa cote connue ne cède qu'à une autre cote.
 */
export function keepKnownColekaPrices(
  ledger: ColekaPriceLedger,
  previous: ColekaPriceLedger | null,
): { ledger: ColekaPriceLedger; kept: number } {
  if (!previous?.cards.length) return { ledger, kept: 0 };
  const fresh = new Map(ledger.cards.map((row) => [row.colekaId, row]));
  const known = previous.cards.filter((row) => {
    if (colekaRowPreferredCents(row) == null) return false;
    const now = fresh.get(row.colekaId);
    return !now || now.printKey === row.printKey;
  });
  const cards = mergeColekaPriceRows([...known, ...ledger.cards]);
  const knownRows = new Set(known);
  return {
    ledger: { ...ledger, ...ledgerTotals(cards), cards },
    kept: cards.filter((row) => knownRows.has(row)).length,
  };
}

function ledgerTotals(
  cards: readonly ColekaPriceRow[],
): Pick<ColekaPriceLedger, "uniqueItems" | "withQuotation" | "withPrintKey"> {
  return {
    uniqueItems: cards.length,
    withQuotation: cards.filter((c) => c.quotationCents != null).length,
    withPrintKey: cards.filter((c) => Boolean(c.printKey)).length,
  };
}

export async function harvestColekaDealsForPack(
  packId: string,
  targets: readonly ColekaDealsRubriqueTarget[],
  opts: HarvestColekaDealsOpts = {},
): Promise<ColekaPriceLedger> {
  const rubriqueSummaries: ColekaPriceLedger["rubriques"] = [];
  const allRows: ColekaPriceRow[] = [];
  let offerCount = 0;

  for (const target of targets) {
    const result = await fetchColekaRubriqueDeals(target.rubriqueId, {
      signal: opts.signal,
      lang: opts.lang ?? "fr",
      nbs: opts.nbs ?? 200,
      cookie: opts.cookie,
    });
    offerCount += result.offerCount;
    const rows = result.items.map((deal) => dealToColekaPriceRow(deal, target));
    const withQuotation = rows.filter((r) => r.quotationCents != null).length;
    rubriqueSummaries.push({
      id: target.rubriqueId,
      label: target.label,
      offerCount: result.offerCount,
      uniqueItems: rows.length,
      withQuotation,
      listedCount: target.listedCount ?? null,
    });
    allRows.push(...rows);
  }

  const cards = mergeColekaPriceRows(allRows);
  return {
    source: `coleka.com deals ajax (${packId})`,
    sourceId: "coleka-deals",
    packId,
    fetchedAt: new Date().toISOString(),
    rubriques: rubriqueSummaries,
    offerCount,
    ...ledgerTotals(cards),
    cards,
  };
}

export function writeColekaPriceLedger(
  outPath: string,
  ledger: ColekaPriceLedger,
): string {
  writeJsonFile(outPath, ledger);
  return outPath;
}

export function readColekaPriceLedger(
  filePath: string,
): ColekaPriceLedger | null {
  if (!existsSync(filePath)) return null;
  return readJsonFile<ColekaPriceLedger>(filePath);
}

/** Prefer quotation (cote) over live marketplace ask. */
export function colekaRowPreferredCents(row: ColekaPriceRow): number | null {
  if (row.quotationCents != null && row.quotationCents > 0) {
    return row.quotationCents;
  }
  if (row.offerCents != null && row.offerCents > 0) return row.offerCents;
  return null;
}

export function colekaPriceCentsByPrintKey(
  ledger: ColekaPriceLedger | null,
): Map<string, number> {
  const out = new Map<string, number>();
  if (!ledger) return out;
  for (const row of ledger.cards) {
    const pk = row.printKey?.trim();
    if (!pk) continue;
    const cents = colekaRowPreferredCents(row);
    if (cents == null) continue;
    if (!out.has(pk)) out.set(pk, cents);
  }
  return out;
}
