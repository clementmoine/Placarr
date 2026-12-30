import path from "node:path";

import { createLocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";

import { ninjaRanksPrintKey } from "../printKey";
import {
  narutoRanksCuratedDir,
  narutoRanksSourcePath,
  NARUTO_RANKS_PACK_ID,
} from "../pack";
import {
  INKWORKS_CHECKLIST_FILE,
  SUPPLEMENTAL_PROMOS_FILE,
  type InkworksChecklist,
  type InkworksChecklistCard,
  type SupplementalChecklist,
} from "../sources/lists";
import { readJsonFile, readJsonFileIfExists } from "@/lib/fs/jsonFile";

export type { InkworksChecklistCard };

type EuropeanNsChecklist = {
  source: string;
  notUs: boolean;
  cards: InkworksChecklistCard[];
};

export function inkworksChecklistPath(): string {
  return narutoRanksSourcePath(INKWORKS_CHECKLIST_FILE);
}

/** Une liste absente se lit vide : la Sync la refait (`sources/lists.ts`). */
export function readInkworksChecklist(): InkworksChecklist {
  return (
    readJsonFileIfExists<InkworksChecklist>(inkworksChecklistPath()) ?? {
      source: "",
      wayback: "",
      cards: [],
    }
  );
}

export type RanksLedgerBuildReport = {
  rows: number;
  prints: number;
  titles: number;
  skipped: string[];
};

function writeLedgerCards(
  ledger: { source: string; cards: InkworksChecklistCard[] },
  opts: {
    dryRun?: boolean;
    index?: ReturnType<typeof createLocalPrintsIndex>;
  } = {},
): RanksLedgerBuildReport {
  const skipped: string[] = [];
  const rows = [];

  for (const card of ledger.cards) {
    const printKey = ninjaRanksPrintKey(card.setCode, card.number);
    if (!printKey) {
      skipped.push(card.printed);
      continue;
    }
    const name = card.name.trim();
    if (!name) {
      skipped.push(card.printed);
      continue;
    }
    rows.push({
      printKey,
      setCode: card.setCode.trim().toLowerCase(),
      number: card.number.trim().toLowerCase(),
      cardType: card.setCode.trim().toLowerCase(),
      sourceUrl: ledger.source,
      titles: [
        {
          lang: "en",
          fullName: name,
          rarity: card.rarity ?? null,
        },
      ],
    });
  }

  const report: RanksLedgerBuildReport = {
    rows: ledger.cards.length,
    prints: rows.length,
    titles: rows.length,
    skipped,
  };
  if (opts.dryRun) return report;

  const index = opts.index ?? createLocalPrintsIndex(NARUTO_RANKS_PACK_ID);
  index.writePrints(rows);
  return report;
}

export function buildNinjaRanksFromLedgers(
  opts: {
    dryRun?: boolean;
    index?: ReturnType<typeof createLocalPrintsIndex>;
  } = {},
): RanksLedgerBuildReport {
  const ledger = readInkworksChecklist();
  return writeLedgerCards(
    { source: ledger.wayback, cards: ledger.cards },
    opts,
  );
}

const EUROPEAN_NS_FILE = "european-ns-checklist.json";

export function europeanNsChecklistPath(): string {
  return path.join(narutoRanksCuratedDir(), "sources", EUROPEAN_NS_FILE);
}

export function readEuropeanNsChecklist(): EuropeanNsChecklist {
  return readJsonFile<EuropeanNsChecklist>(europeanNsChecklistPath());
}

/** NS1–6 : insert EU, absent de la checklist Inkworks US. */
export function buildEuropeanNsFromLedger(
  opts: {
    dryRun?: boolean;
    index?: ReturnType<typeof createLocalPrintsIndex>;
  } = {},
): RanksLedgerBuildReport {
  return writeLedgerCards(readEuropeanNsChecklist(), opts);
}

export function supplementalPromosChecklistPath(): string {
  return narutoRanksSourcePath(SUPPLEMENTAL_PROMOS_FILE);
}

export function readSupplementalPromosChecklist(): SupplementalChecklist {
  return (
    readJsonFileIfExists<SupplementalChecklist>(
      supplementalPromosChecklistPath(),
    ) ?? { source: "", cards: [] }
  );
}

/** Promos attestées hors feuille Inkworks US (ex. PN-SD2006 SDCC). */
export function buildSupplementalPromosFromLedger(
  opts: {
    dryRun?: boolean;
    index?: ReturnType<typeof createLocalPrintsIndex>;
  } = {},
): RanksLedgerBuildReport {
  return writeLedgerCards(readSupplementalPromosChecklist(), opts);
}
