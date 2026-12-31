import { existsSync } from "node:fs";

import { packCardDir } from "@/lib/packPaths";
import { installCardFace } from "@/providers/shared/cardCatalogue/faceInstall";
import type {
  LocalPrintAssetWrite,
  LocalPrintsIndex,
  LocalPrintWrite,
} from "@/providers/shared/cardCatalogue/localPrintsIndex";

import { matchChitoroshopToDbsjccPrint } from "../harvest/chitoroshop";
import { DBS_JCC_PACK_ID } from "../pack";
import { dbsjccPrintKey } from "../printKey";
import { cardFolderName } from "../scrape/dbzcollection";
import { candidatesForNumber } from "./numberCandidates";
import { readJsonFile } from "@/lib/fs/jsonFile";
import { createLog } from "@/lib/log";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

type JapaneseShopFace = {
  printed: string;
  number: string;
  setHint: string | null;
  productUrl: string;
  /** `null` : pas de photo chez la boutique, le titre reste utile. */
  url: string | null;
  ingest?: boolean;
};

export type InstallJapaneseShopFacesReport = {
  listed: number;
  matched: number;
  minted: number;
  titles: number;
  faces: number;
  skipped: string[];
  unmatched: string[];
};

export async function installDbsJccJapaneseShopFaces<
  Row extends JapaneseShopFace,
>(
  index: LocalPrintsIndex,
  opts: { downloadFaces?: boolean },
  {
    ledgerPath,
    source,
    referer,
    titleLanguage,
    title,
  }: {
    ledgerPath: string;
    source: string;
    referer: string;
    titleLanguage: "en" | "ja";
    title: (row: Row) => string | null;
  },
): Promise<InstallJapaneseShopFacesReport> {
  const faces = existsSync(ledgerPath)
    ? (readJsonFile<{ faces?: Row[] }>(ledgerPath).faces ?? []).filter(
        (row) => row.ingest !== false,
      )
    : [];
  const skipped: string[] = [];
  const unmatched: string[] = [];
  const printRows: LocalPrintWrite[] = [];
  const assets: LocalPrintAssetWrite[] = [];
  let matched = 0;
  let minted = 0;
  let downloaded = 0;

  for (const row of faces) {
    const candidates = candidatesForNumber(index, row.number);
    const decision = matchChitoroshopToDbsjccPrint(
      row.number,
      row.setHint,
      candidates,
    );

    let printKey: string;
    let setCode: string;
    let number = row.number;
    let grouping: string | null = null;

    if (decision.kind === "skip") {
      skipped.push(`${row.printed}: ${decision.reason}`);
      unmatched.push(row.printed);
      rawLog.info(`── ${source} skip — ${row.printed}: ${decision.reason}`);
      continue;
    }

    if (decision.kind === "mint") {
      const key = dbsjccPrintKey(decision.setCode, row.printed);
      if (!key) {
        skipped.push(`${row.printed}: cannot mint printKey`);
        unmatched.push(row.printed);
        continue;
      }
      printKey = key;
      setCode = decision.setCode;
      minted += 1;
    } else {
      printKey = decision.print.printKey;
      setCode = decision.print.setCode;
      number = decision.print.number;
      grouping = decision.print.grouping;
      matched += 1;
    }

    const titles: Array<{
      lang: string;
      fullName: string;
      rarity?: string | null;
    }> = [];
    const name = title(row)?.trim();
    if (name) titles.push({ lang: titleLanguage, fullName: name });

    // Mint always needs a prints row; match only when we have a source title to add
    // (avoid clobbering FR source_url when there is nothing new to write).
    if (decision.kind === "mint" || titles.length > 0) {
      printRows.push({
        printKey,
        setCode,
        number,
        cardType: setCode,
        grouping,
        ...(decision.kind === "mint" ? { sourceUrl: row.productUrl } : {}),
        titles,
      });
    }

    if (opts.downloadFaces === false || !row.url) continue;

    const destDir = packCardDir(DBS_JCC_PACK_ID, {
      set: setCode,
      lang: "ja",
      card: cardFolderName(number, grouping),
    });
    const artName = `art.${source}.jpg`;
    const installed = await installCardFace({
      destDir,
      artName,
      url: row.url,
      referer,
      minBytes: 2_000,
      timeoutMs: 30_000,
    });
    if (!installed) {
      skipped.push(`${row.printed}: face download failed`);
      continue;
    }
    if (installed.downloaded) downloaded += 1;
    assets.push({
      printKey,
      lang: "ja",
      art: installed.art,
      sourceUrl: row.url,
    });
  }

  let titles = 0;
  if (printRows.length) {
    titles = index.writePrints(printRows).titles;
  }
  if (assets.length) index.writeAssets(assets);

  return {
    listed: faces.length,
    matched,
    minted,
    titles,
    faces: downloaded,
    skipped,
    unmatched,
  };
}
