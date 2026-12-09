import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { runWithConcurrency } from "@/lib/async";
import { refreshPokemonFaceDecision } from "../disk/faceChoice";
import { syncTcgdexPrintAssetsFromDisk } from "../indexStore";

type FaceOutcome = "written" | "skipped" | "failed" | "unmapped";

export function writeJapaneseFace(
  cardDir: string,
  artName: string,
  buf: Buffer,
) {
  mkdirSync(cardDir, { recursive: true });
  writeFileSync(path.join(cardDir, artName), buf);
  refreshPokemonFaceDecision(cardDir, "ja");
}

export async function runJapaneseFaceBatch<Row extends { printKey: string }>(
  prints: readonly Row[],
  opts: {
    concurrency?: number;
    onProgress?: (done: number, total: number) => void;
  },
  report: {
    tried: number;
    written: number;
    skipped: number;
    failed: number;
    unmapped?: number;
  },
  writtenKeys: string[],
  runOne: (row: Row) => Promise<FaceOutcome>,
) {
  const concurrency = Math.max(1, Math.min(opts.concurrency ?? 6, 12));
  let done = 0;
  await runWithConcurrency(prints, concurrency, async (row) => {
    const outcome = await runOne(row);
    report.tried += 1;
    if (outcome === "written") writtenKeys.push(row.printKey);
    if (outcome === "unmapped") {
      report.unmapped = (report.unmapped ?? 0) + 1;
    } else {
      report[outcome] += 1;
    }
    opts.onProgress?.(++done, prints.length);
  });
}

export function syncWrittenJapaneseFaces(
  printKeys: readonly string[],
  cardsRoot?: string,
): number {
  return printKeys.length && !cardsRoot
    ? syncTcgdexPrintAssetsFromDisk({ printKeys, languages: ["ja"] })
    : 0;
}
