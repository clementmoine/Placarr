/**
 * Ledger des noms FR dbzcollection (champ « Nom » de chaque carte, lu sur
 * la page série du catalogue). Certaines cartes n'ont pas de Nom (ex.
 * Part 2 D-127) — absentes du ledger.
 */
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";

import {
  DBZC_ORIGIN,
  loadDbzcListingHtml,
} from "@/providers/dragonball/shared/dbzcollection/site";
import { packStagingDir } from "@/lib/packPaths";

import { DBS_JCC_PACK_ID, dbsJccSyncedSourcePath } from "../pack";
import {
  dbzcSerieUrl,
  parseDbzcollectionListing,
} from "../parse/dbzcollection";
import { dbzcDetailForTile } from "./dbzcollectionArchive";
import { parseDbsjccNumber } from "../printKey";
import { readJsonFile, writeJsonFile } from "@/lib/fs/jsonFile";

export type DbzcollectionNameRow = {
  setCode: string;
  printed: string;
  number: string;
  cardId: string;
  name: string;
  rarity: string | null;
};

type DbzcLedger = {
  sets?: Array<{ ids: string; setCode: string; label?: string }>;
};

const LEDGER_SETS = dbsJccSyncedSourcePath("dbzcollection.json");

export function dbsJccDbzcollectionNamesLedgerPath(): string {
  return dbsJccSyncedSourcePath("dbzcollection-names.json");
}

function loadSets(): Array<{ ids: string; setCode: string }> {
  if (!existsSync(LEDGER_SETS)) return [];
  const doc = readJsonFile<DbzcLedger>(LEDGER_SETS);
  return (doc.sets ?? [])
    .map((row) => ({
      ids: String(row.ids ?? "").trim(),
      setCode: String(row.setCode ?? "")
        .trim()
        .toLowerCase(),
    }))
    .filter((row) => row.ids && row.setCode);
}

export async function harvestDbzcollectionNames(opts?: {
  setCodes?: readonly string[];
  delayMs?: number;
  /** Resume: skip cardIds already in an existing ledger. */
  resume?: boolean;
}): Promise<{ named: number; missingNom: number; path: string }> {
  const outPath = dbsJccDbzcollectionNamesLedgerPath();
  mkdirSync(path.dirname(outPath), { recursive: true });
  const delayMs = opts?.delayMs ?? 120;
  const want = opts?.setCodes
    ? new Set(opts.setCodes.map((c) => c.trim().toLowerCase()))
    : null;

  const prevByCardId = new Map<string, DbzcollectionNameRow>();
  if (opts?.resume !== false && existsSync(outPath)) {
    try {
      const prev = readJsonFile<{
        names?: DbzcollectionNameRow[];
      }>(outPath);
      for (const row of prev.names ?? []) {
        if (row.cardId) prevByCardId.set(row.cardId, row);
      }
    } catch {
      /* start fresh */
    }
  }

  const rows: DbzcollectionNameRow[] = [...prevByCardId.values()];
  let missingNom = 0;

  for (const set of loadSets()) {
    if (want && !want.has(set.setCode)) continue;
    // `listing_<set>.html` = capture du site 2v2 : gardée telle quelle.
    const html = await loadDbzcListingHtml({
      listingUrl: dbzcSerieUrl(set.ids),
      dest: path.join(
        packStagingDir(DBS_JCC_PACK_ID),
        "dbzcollection-names",
        `serie_${set.setCode}.html`,
      ),
      force: true,
      delayMs,
    });
    if (!html) continue;
    const { cards } = parseDbzcollectionListing(html);
    for (const card of cards) {
      if (prevByCardId.has(card.cardId)) continue;
      const detail = dbzcDetailForTile(set.setCode, card);
      const name = detail.name?.trim() || "";
      if (!name) {
        missingNom += 1;
        continue;
      }
      const number =
        parseDbsjccNumber(detail.printed ?? card.printed) ??
        parseDbsjccNumber(card.printed);
      if (!number) continue;
      const printed =
        (detail.printed ?? card.printed).trim().toUpperCase() || card.printed;
      const row: DbzcollectionNameRow = {
        setCode: set.setCode,
        printed,
        number,
        cardId: card.cardId,
        name,
        rarity: detail.rarity?.trim() || card.rarityTile || null,
      };
      rows.push(row);
      prevByCardId.set(card.cardId, row);
    }
    // Persist incrementally so a long crawl survives interruption.
    writeNamesLedger(outPath, rows, missingNom);
  }

  writeNamesLedger(outPath, rows, missingNom);
  return { named: rows.length, missingNom, path: outPath };
}

function writeNamesLedger(
  outPath: string,
  rows: DbzcollectionNameRow[],
  missingNom: number,
): void {
  const sorted = [...rows].sort(
    (a, b) =>
      a.setCode.localeCompare(b.setCode) ||
      a.number.localeCompare(b.number, "en", { numeric: true }),
  );
  writeJsonFile(outPath, {
    source: "dbzcollection.fr card detail Nom",
    lang: "fr",
    observed: new Date().toISOString().slice(0, 10),
    url: `${DBZC_ORIGIN}/catalogue/`,
    note: "Only cards whose series page exposes a Nom. Missing Nom ≠ unknown card.",
    missingNomSampleHint:
      "Part 2 D-127 has no Nom on dbzcollection — use carddass.fr / Part 1 same number.",
    missingNom,
    names: sorted,
  });
}
