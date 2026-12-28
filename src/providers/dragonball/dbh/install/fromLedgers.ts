/**
 * Install DBH ledger into local prints index + optional face download.
 */
import path from "node:path";

import { packCardDir } from "@/lib/packPaths";
import type { LocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";
import { createPrintInstallBatch } from "@/providers/shared/cardCatalogue/printInstallBatch";

import { DBH_PACK_ID } from "../pack";
import { dbhPrintKey } from "../printKey";
import { readDbhLedger } from "../scrape/cardlist";

export async function installDbhFromLedger(
  index: LocalPrintsIndex,
  opts: { downloadFaces?: boolean; faceLimit?: number } = {},
): Promise<{ prints: number; titles: number; faces: number }> {
  const cards = readDbhLedger();
  const prints = createPrintInstallBatch(index);
  for (const card of cards) {
    const printKey = dbhPrintKey(card.set, card.number);
    const nameJa = (card.nameJa ?? "").trim();
    if (!printKey || !nameJa) continue;
    prints.addPrint({
      printKey,
      setCode: card.set,
      number: card.number,
      cardType: card.set,
      category: card.categoryLabel || null,
      // La page de la série : l'URL d'une image n'est pas une preuve ouvrable.
      sourceUrl: card.pageUrl ?? null,
      titles: [
        {
          lang: "ja",
          fullName: nameJa,
          rarity: card.rarity ?? null,
        },
      ],
    });
  }
  // Écrit avant les images : une Sync interrompue garde les cartes.
  const written = prints.commit();
  if (opts.downloadFaces === false) return written;

  const faces = createPrintInstallBatch(index);
  for (const card of cards.slice(0, opts.faceLimit)) {
    const printKey = dbhPrintKey(card.set, card.number);
    if (!printKey) continue;
    await faces.installFace({
      printKey,
      lang: "ja",
      destDir: packCardDir(DBH_PACK_ID, {
        set: card.set,
        lang: "ja",
        card: card.number,
      }),
      artName: `art${path.extname(new URL(card.faceUrl).pathname) || ".jpg"}`,
      url: card.faceUrl,
      minBytes: 1_500,
      timeoutMs: 30_000,
    });
  }
  return { ...written, faces: faces.commit().faces };
}
