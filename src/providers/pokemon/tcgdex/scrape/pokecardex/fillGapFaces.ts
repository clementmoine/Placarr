/**
 * Scans PokéCardex → `art.pokecardex.jpg` pour les tirages FR et EN encore
 * sans aucune face, dans les seuls sets de `gapSets`.
 *
 * Le dossier de langue du site ne garantit rien (`TK3-M/US` sert des cartes
 * françaises, `PRXY/FR/94` une carte anglaise) : un set n'entre dans `gapSets`
 * qu'après une planche contact, langue par langue. Le fichier scan vient du
 * crosswalk appris par le contenu (ADR-029) ; une carte non attestée reste vide.
 */
import {
  crosswalkCardForPrint,
  type SetCrosswalk,
} from "@/providers/shared/setCrosswalk/learnSetCrosswalk";
import { readSetCrosswalk } from "@/providers/shared/setCrosswalk/store";

import { POKEMON_PACK_ID } from "../../../paths";
import {
  listPokemonFaceGapTargets,
  type PokemonFaceGapTarget,
} from "../faceGaps";
import { POKECARDEX_CROSSWALK_SOURCE } from "../setCrosswalks";
import { fillPokecardexFacesForSet, type PokecardexCardScan } from "./fillSets";
import {
  loadPokecardexForeignScanKeys,
  loadPokecardexGapSetIds,
} from "./seriesCodes";

export type PokecardexGapFillReport = {
  lang: string;
  prints: number;
  written: number;
  unmapped: number;
  failed: number;
};

export async function fillPokecardexGapFaces(opts: {
  lang: "fr" | "en";
  cardsRoot?: string;
  /** Test seams. */
  prints?: readonly PokemonFaceGapTarget[];
  crosswalk?: SetCrosswalk | null;
  downloadImage?: (url: string) => Promise<Buffer | null>;
}): Promise<PokecardexGapFillReport> {
  const { lang } = opts;
  const checked = loadPokecardexGapSetIds(lang);
  const foreign = loadPokecardexForeignScanKeys(lang);
  const prints = (
    opts.prints ??
    listPokemonFaceGapTargets({
      languages: [lang],
      setIds: [...checked],
      withoutCatalogueArt: true,
    })
  ).filter(
    (print) =>
      print.lang === lang &&
      checked.has(print.setId.toLowerCase()) &&
      !foreign.has(
        `${print.setId.toLowerCase()}/${print.localId.trim().toLowerCase()}`,
      ),
  );
  const report: PokecardexGapFillReport = {
    lang,
    prints: prints.length,
    written: 0,
    unmapped: 0,
    failed: 0,
  };
  if (prints.length === 0) return report;

  // Appris sur les titres français ; numéros et fichiers valent pour les deux.
  const crosswalk =
    opts.crosswalk === undefined
      ? readSetCrosswalk(POKEMON_PACK_ID, POKECARDEX_CROSSWALK_SOURCE, "fr")
      : opts.crosswalk;

  const bySet = new Map<string, PokecardexCardScan[]>();
  for (const print of prints) {
    const card = crosswalk
      ? crosswalkCardForPrint(crosswalk, print.setId, print.localId)
      : null;
    if (!card) {
      report.unmapped += 1;
      continue;
    }
    const cards = bySet.get(print.setId) ?? [];
    cards.push({ localId: print.localId, code: card.code, file: card.key });
    bySet.set(print.setId, cards);
  }
  for (const [setId, cards] of bySet) {
    const set = await fillPokecardexFacesForSet({
      setId,
      cards,
      lang,
      cardsRoot: opts.cardsRoot,
      downloadImage: opts.downloadImage,
    });
    report.written += set.written;
    report.failed += set.failed;
  }
  return report;
}
