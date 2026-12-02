/**
 * Install DBH ledger into local prints index + optional face download.
 */
import { existsSync } from "node:fs";

import { packCardDir } from "@/lib/packPaths";
import type { LocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";
import { createPrintInstallBatch } from "@/providers/shared/cardCatalogue/printInstallBatch";

import { DBH_PACK_ID, dbhSyncedSourcePath } from "../pack";
import { dbhPrintKey } from "../printKey";
import type { DbhCard } from "../scrape/cardlist";
import { readJsonFile } from "@/lib/fs/jsonFile";

function loadLedger(): DbhCard[] {
  const p = dbhSyncedSourcePath("carddass-dbh.json");
  if (!existsSync(p)) return [];
  const raw = readJsonFile<{ cards?: DbhCard[] }>(p);
  return raw.cards ?? [];
}

export async function installDbhFromLedger(
  index: LocalPrintsIndex,
  opts: { downloadFaces?: boolean; faceLimit?: number } = {},
): Promise<{ prints: number; titles: number; faces: number }> {
  const cards = loadLedger();
  const batch = createPrintInstallBatch(index);
  let faceAttempts = 0;
  const faceLimit = opts.faceLimit ?? Number.POSITIVE_INFINITY;

  for (const card of cards) {
    const printKey = dbhPrintKey(card.set, card.number);
    if (!printKey) continue;
    const nameJa = (card.nameJa ?? "").trim();
    if (!nameJa) continue;
    batch.addPrint({
      printKey,
      setCode: card.set,
      number: card.number,
      cardType: card.set,
      category: card.categoryLabel || null,
      sourceUrl: card.faceUrl || null,
      titles: [
        {
          lang: "ja",
          fullName: nameJa,
          rarity: card.rarity ?? null,
        },
      ],
    });

    if (opts.downloadFaces === false) continue;
    if (faceAttempts >= faceLimit) continue;
    faceAttempts += 1;

    await batch.installFace({
      printKey,
      lang: "ja",
      destDir: packCardDir(DBH_PACK_ID, {
        set: card.set,
        lang: "ja",
        card: card.number,
      }),
      artName: "art.jpg",
      url: card.faceUrl,
      minBytes: 1_500,
      timeoutMs: 30_000,
    });
  }

  return batch.commit();
}
