import { createLocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";

import { narutoUltraSourcePath, NARUTO_ULTRA_PACK_ID } from "../pack";
import { NARUTO_ULTRA_SET_CODE, ultraChallengePrintKey } from "../printKey";
import { readJsonFileIfExists } from "@/lib/fs/jsonFile";

export type UltraChecklistCard = {
  printed: string;
  number: string;
  name: string;
};

type Checklist = {
  source: string;
  url: string;
  ingest: string;
  cards: UltraChecklistCard[];
};

const CHECKLIST_FILE = "laststicker-checklist.json";

/** Langue des titres : la collection est distribuée en France. */
export const ULTRA_TITLE_LANG = "fr";

export function ultraChecklistPath(): string {
  return narutoUltraSourcePath(CHECKLIST_FILE);
}

export function readUltraChecklist(): Checklist {
  return (
    readJsonFileIfExists<Checklist>(ultraChecklistPath()) ?? {
      source: "",
      url: "",
      ingest: "",
      cards: [],
    }
  );
}

export type UltraLedgerBuildReport = {
  rows: number;
  prints: number;
  titles: number;
  skipped: string[];
};

export function buildUltraChallengeFromLedgers(
  opts: {
    dryRun?: boolean;
    index?: ReturnType<typeof createLocalPrintsIndex>;
  } = {},
): UltraLedgerBuildReport {
  const ledger = readUltraChecklist();
  const skipped: string[] = [];
  const rows = [];

  for (const card of ledger.cards) {
    const printKey = ultraChallengePrintKey(card.number);
    const name = card.name.trim();
    // Une carte sans clé ou sans nom n'est pas une carte à demi : on la laisse
    // dehors et on la nomme, plutôt que d'inscrire une ligne creuse.
    if (!printKey || !name) {
      skipped.push(card.printed);
      continue;
    }
    rows.push({
      printKey,
      setCode: NARUTO_ULTRA_SET_CODE,
      number: card.number.trim().toLowerCase(),
      cardType: NARUTO_ULTRA_SET_CODE,
      sourceUrl: ledger.url,
      titles: [{ lang: ULTRA_TITLE_LANG, fullName: name, rarity: null }],
    });
  }

  const report: UltraLedgerBuildReport = {
    rows: ledger.cards.length,
    prints: rows.length,
    titles: rows.length,
    skipped,
  };
  if (opts.dryRun) return report;

  const index = opts.index ?? createLocalPrintsIndex(NARUTO_ULTRA_PACK_ID);
  index.writePrints(rows);
  return report;
}
