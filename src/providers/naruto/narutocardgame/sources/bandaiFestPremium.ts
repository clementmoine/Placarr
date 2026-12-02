/**
 * BANDAI CARD GAMES Fest — Premium Card Collection vol.00 (JP faces).
 */
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";

import { packCardDir } from "@/lib/packPaths";
import { installCardFace } from "@/providers/shared/cardCatalogue/faceInstall";
import type { LocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";
import { createPrintInstallBatch } from "@/providers/shared/cardCatalogue/printInstallBatch";

import { NARUTO_CARDGAME_PACK_ID } from "../pack";
import { narutoCardgameCuratedDir } from "../curatedPaths";
import { narutoCardgameSourcePath } from "../syncedSources";
import { narutoCardgamePrintKey } from "../printKey";
import { readJsonFile } from "@/lib/fs/jsonFile";
import { printCardFolder } from "@/core/identify/printKey";

const ART_NAME = "art.bandai.webp";
const REFERER =
  "https://www.bandaicardgames-fest.com/26-27/jp/tokyo/products/828.html";

type FestCard = {
  number: string;
  grouping?: string | null;
  nameJa: string;
  faceUrl: string;
};

type FestLedger = {
  sourceId: string;
  url: string;
  setCode: string;
  productNameJa?: string;
  cards: FestCard[];
};

function loadLedger(): FestLedger {
  const file = narutoCardgameSourcePath("bandai-fest-premium-vol00.json");
  return readJsonFile<FestLedger>(file);
}

export async function installBandaiFestPremiumVol00(
  index: LocalPrintsIndex,
  opts: { downloadFaces?: boolean } = {},
): Promise<{ prints: number; titles: number; faces: number }> {
  const ledger = loadLedger();
  const setCode = (ledger.setCode || "premium00").trim().toLowerCase();
  const batch = createPrintInstallBatch(index);

  for (const card of ledger.cards) {
    const number = card.number.trim().toLowerCase();
    const grouping = card.grouping?.trim().toLowerCase() || null;
    const printKey = narutoCardgamePrintKey(setCode, number, grouping);
    if (!printKey) continue;
    const diskNumber = printCardFolder(number, grouping);

    batch.addPrint({
      printKey,
      setCode,
      number,
      grouping,
      cardType: "card",
      category: "Chakra",
      sourceUrl: ledger.url,
      titles: [
        {
          lang: "ja",
          fullName: card.nameJa,
          rarity: "Premium",
        },
      ],
    });

    if (opts.downloadFaces === false) continue;

    await batch.installFace({
      printKey,
      lang: "ja",
      destDir: packCardDir(NARUTO_CARDGAME_PACK_ID, {
        set: setCode,
        lang: "ja",
        card: diskNumber,
      }),
      artName: ART_NAME,
      url: card.faceUrl,
      referer: REFERER,
      minBytes: 8_000,
    });
  }

  return batch.commit();
}

/** Copy Fest packshot into curated products for sealed ingest. */
export async function ensureBandaiFestPremiumPackshot(): Promise<
  string | null
> {
  const ledger = loadLedger() as FestLedger & { packshotUrl?: string };
  const url = ledger.packshotUrl?.trim();
  if (!url) return null;
  const destDir = path.join(
    narutoCardgameCuratedDir(),
    "products",
    "premium-chakra-vol00-jp",
    "ja",
  );
  mkdirSync(destDir, { recursive: true });
  const dest = path.join(destDir, "art.bandai.webp");
  if (existsSync(dest)) return dest;
  const installed = await installCardFace({
    destDir,
    artName: "art.bandai.webp",
    url,
    referer: REFERER,
    minBytes: 4_000,
  });
  return installed ? dest : null;
}
