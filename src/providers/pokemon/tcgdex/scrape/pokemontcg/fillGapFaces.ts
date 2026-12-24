/**
 * Scans pokemontcg.io → `art.pokemontcg.png` pour les tirages **anglais**
 * encore sans aucune face (galeries Épée et Bouclier, Shining Legends,
 * promos…). Le scan vient du crosswalk appris par le contenu (ADR-029) : un
 * tirage non attesté reste vide.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { runWithConcurrency } from "@/lib/async";
import {
  crosswalkCardForPrint,
  type SetCrosswalk,
} from "@/providers/shared/setCrosswalk/learnSetCrosswalk";

import {
  pokemonFaceFilename,
  refreshPokemonFaceDecision,
} from "../../disk/faceChoice";
import { pokemonPaperCardDir } from "../../disk/paperCardDisk";
import {
  listPokemonFaceGapTargets,
  type PokemonFaceGapTarget,
} from "../faceGaps";
import { downloadPokemonFace, POKEMONTCG_IO_LANGS } from "../faces";
import { learnPokemontcgSetCrosswalk } from "../setCrosswalks";
import { refreshPokemontcgCardIndex } from "./cardIndex";

export type PokemontcgGapFillReport = {
  prints: number;
  written: number;
  unmapped: number;
  failed: number;
};

async function learnFromSource(): Promise<SetCrosswalk | null> {
  const index = await refreshPokemontcgCardIndex();
  return learnPokemontcgSetCrosswalk({ index })?.crosswalk ?? null;
}

export async function fillPokemontcgGapFaces(
  opts: {
    cardsRoot?: string;
    onProgress?: (message: string) => void;
    /** Test seams. */
    prints?: readonly PokemonFaceGapTarget[];
    loadCrosswalk?: () => Promise<SetCrosswalk | null>;
    downloadImage?: (url: string) => Promise<Buffer | null>;
  } = {},
): Promise<PokemontcgGapFillReport> {
  const prints = (
    opts.prints ?? listPokemonFaceGapTargets({ languages: POKEMONTCG_IO_LANGS })
  ).filter((print) => POKEMONTCG_IO_LANGS.includes(print.lang));
  const report: PokemontcgGapFillReport = {
    prints: prints.length,
    written: 0,
    unmapped: 0,
    failed: 0,
  };
  // Aucun trou : l'index de la source n'est même pas relu.
  if (prints.length === 0) return report;

  const crosswalk = await (opts.loadCrosswalk ?? learnFromSource)();
  const downloadImage = opts.downloadImage ?? downloadPokemonFace;

  const targets: { print: PokemonFaceGapTarget; url: string }[] = [];
  for (const print of prints) {
    const card = crosswalk
      ? crosswalkCardForPrint(crosswalk, print.setId, print.localId)
      : null;
    if (card) targets.push({ print, url: card.key });
    else report.unmapped += 1;
  }

  let done = 0;
  await runWithConcurrency(targets, 4, async ({ print, url }) => {
    const buf = await downloadImage(url);
    done += 1;
    if (done % 100 === 0) {
      opts.onProgress?.(`pokemontcg.io EN ${done}/${targets.length}`);
    }
    if (!buf) {
      report.failed += 1;
      return;
    }
    const cardDir = pokemonPaperCardDir({
      setId: print.setId,
      lang: print.lang,
      localId: print.localId,
      cardsRoot: opts.cardsRoot,
    });
    mkdirSync(cardDir, { recursive: true });
    writeFileSync(
      path.join(cardDir, pokemonFaceFilename("pokemontcg", "art", "png")),
      buf,
    );
    refreshPokemonFaceDecision(cardDir, print.lang);
    report.written += 1;
  });
  return report;
}
