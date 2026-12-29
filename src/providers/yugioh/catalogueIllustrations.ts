/**
 * Dessin seul de Master Duel montré comme **illustration du jeu** sur la fiche
 * d'une carte : une face « en plus », jamais la face, non possédée (elle ne
 * comble pas une carte sans image). Le fichier est partagé entre les éditions
 * (`foil/textures/illust/<numéro Konami>.webp`, écrit par `sources/masterDuelIllustrations`).
 *
 * Le commun reste aveugle : il demande au pack ses faces « en plus » via le
 * crochet `supplementalFaces` ; toute la logique Yu-Gi-Oh! vit ici.
 */
import { existsSync } from "node:fs";

import type { CatalogueFaceFile } from "@/lib/admin/catalogueCards";

import { catalogueFoilPrints } from "./foil/syncFoilMasks";
import { YUGIOH_PACK_ID } from "./pack";
import {
  illustArt,
  masterDuelIllustFile,
  readMasterDuelIllustrations,
} from "./sources/masterDuelIllustrationsStore";

/** printKey → numéro Konami du dessin présent. Construit une fois, vidé au besoin. */
let byPrint: Map<string, number> | null = null;

function printToDrawing(): Map<string, number> {
  if (byPrint) return byPrint;
  const drawings = readMasterDuelIllustrations();
  // passcode → numéro Konami, pour les seuls dessins réellement sur le disque.
  const konamiOf = new Map<string, number>();
  for (const [id, row] of Object.entries(drawings)) {
    const konamiId = Number(id);
    if (row.passcode && existsSync(masterDuelIllustFile(konamiId))) {
      konamiOf.set(row.passcode, konamiId);
    }
  }
  const m = new Map<string, number>();
  for (const print of catalogueFoilPrints()) {
    const konamiId = print.card?.passcode
      ? konamiOf.get(print.card.passcode)
      : undefined;
    if (konamiId != null) m.set(print.printKey, konamiId);
  }
  byPrint = m;
  return m;
}

/** À appeler quand le catalogue ou les dessins changent sur le disque. */
export function clearMasterDuelIllustrationCache(): void {
  byPrint = null;
}

/**
 * Face « en plus » d'un tirage : le dessin Master Duel de sa carte, en
 * illustration sourcée. Vide si la carte n'a pas de dessin. `borrowedFrom` la
 * tient hors des faces possédées (jamais la face, ne comble pas la carte).
 */
export function masterDuelSupplementalFaces(row: {
  printKey: string;
  lang: string;
}): CatalogueFaceFile[] {
  const konamiId = printToDrawing().get(row.printKey);
  if (konamiId == null) return [];
  return [
    {
      lang: row.lang,
      role: "face",
      // basename → artKind illustration (jamais défaut) ; libellé, pas le vrai nom.
      file: "art.masterduel.illustration.webp",
      source: "masterduel",
      url: `/assets/${YUGIOH_PACK_ID}/${illustArt(konamiId)}`,
      shown: false,
      borrowedFrom: row.printKey,
    },
  ];
}
