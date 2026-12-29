/**
 * Le jeu n'a pour l'instant que des visuels anglais et japonais : les sites
 * servent la même image anglaise sur leurs pages française et japonaise. Un
 * recto identique, au bit près, à l'anglais est donc un visuel anglais. Le
 * jour où une vraie face française paraît, elle diffère et elle reste.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { cardDiskIdFromPrintKey } from "@/lib/packAssetUrls";
import { packCardDir } from "@/lib/packPaths";
import { dropMisfiledFaces } from "@/providers/shared/cardCatalogue/dropMisfiledFaces";
import type { LocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";

import { NARUTO_CARDGAME_PACK_ID } from "../pack";

function faceDir(printKey: string, lang: string): string | null {
  const disk = cardDiskIdFromPrintKey(printKey, lang);
  return disk && packCardDir(NARUTO_CARDGAME_PACK_ID, disk);
}

export function dropEnglishFaceCopies(
  index: Pick<LocalPrintsIndex, "clearArts" | "listRowsForLanguage">,
): number {
  const copies: { printKey: string; lang: string; art: string }[] = [];
  for (const lang of ["fr", "ja"]) {
    for (const { printKey } of index.listRowsForLanguage(lang)) {
      const dir = faceDir(printKey, lang);
      const enDir = faceDir(printKey, "en");
      if (!dir || !enDir || !existsSync(dir)) continue;
      for (const art of readdirSync(dir)) {
        const english = path.join(enDir, art);
        if (!art.startsWith("art.") || !existsSync(english)) continue;
        if (readFileSync(path.join(dir, art)).equals(readFileSync(english))) {
          copies.push({ printKey, lang, art });
        }
      }
    }
  }
  return dropMisfiledFaces(index, NARUTO_CARDGAME_PACK_ID, copies).files;
}
