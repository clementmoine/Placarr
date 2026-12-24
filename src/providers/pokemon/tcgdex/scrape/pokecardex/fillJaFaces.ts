/**
 * Scans japonais PokéCardex → `art.pokecardex.jpg` pour les tirages JA encore
 * sans aucune face (e-Card, ADV, PCG, web, secrètes Soleil et Lune).
 *
 * Le site titre ces cartes en français et TCGdex en japonais (souvent traduit
 * à la machine) : le crosswalk par titres (ADR-029) n'a pas de prise. Les
 * séries sont donc déclarées ici, chacune vérifiée le 2026-12-24 : mêmes
 * numéros imprimés que le catalogue, espèces concordantes. La page de la série
 * reste l'attestation : un numéro qu'elle ne liste pas reste vide.
 *
 * Les scans portent le filigrane du site : ils ne comblent que des trous.
 */
import {
  pokemonFaceFilename,
  resolvePokemonArtFilename,
} from "../../disk/faceChoice";
import { pokemonPaperCardDir } from "../../disk/paperCardDisk";
import {
  listPokemonFaceGapTargets,
  type PokemonFaceGapTarget,
} from "../faceGaps";
import {
  runJapaneseFaceBatch,
  syncWrittenJapaneseFaces,
  writeJapaneseFace,
} from "../japaneseFaceBatch";
import { downloadScan } from "./downloadScan";
import { pokecardexJaScanUrl } from "./scanUrl";
import {
  fetchPokecardexHtml,
  parsePokecardexSeriesPage,
  POKECARDEX_ORIGIN,
} from "./seriesIndex";

/** Set JA du catalogue → code de la zone japonaise du site. */
export const POKECARDEX_JA_SERIES: Readonly<Record<string, string>> = {
  e1: "ES1",
  e3: "ES3",
  e4: "ES4",
  e5: "ES5",
  web1: "PW",
  adv1: "ADV1",
  pcg1: "PCG1",
  pcg2: "PCG2",
  pcg3: "PCG3",
  pcg4: "PCG4",
  pcg5: "PCG5",
  pcg6: "PCG6",
  pcg7: "PCG7",
  pcg8: "PCG8",
  pcg9: "PCG9",
  sm1p: "SM1P",
  sm2p: "SM2P",
  sm3p: "SM3P",
  sm4p: "SM4P",
  sm5p: "SM5P",
};

export type PokecardexJaFillReport = {
  prints: number;
  tried: number;
  written: number;
  skipped: number;
  failed: number;
  unmapped: number;
  assetsSynced: number;
};

/** `003/106`, `003` → `3`. */
function collectorNumber(raw: string): string {
  const head = raw.split("/")[0]!.trim();
  return head.replace(/^0+(?=.)/, "").toUpperCase();
}

/** Numéro imprimé → rang (nom du fichier scan) ; numéro en double : retiré. */
function scanRankByNumber(html: string): Map<string, string> {
  const ranks = new Map<string, string>();
  const ambiguous = new Set<string>();
  for (const card of parsePokecardexSeriesPage(html).cards) {
    const number = collectorNumber(card.number);
    if (ranks.has(number)) ambiguous.add(number);
    else ranks.set(number, card.key);
  }
  for (const number of ambiguous) ranks.delete(number);
  return ranks;
}

export async function fillPokecardexJaFaces(
  opts: {
    cardsRoot?: string;
    onProgress?: (done: number, total: number) => void;
    /** Test seams. */
    prints?: readonly PokemonFaceGapTarget[];
    fetchHtml?: (url: string) => Promise<string | null>;
    downloadImage?: (url: string) => Promise<Buffer | null>;
  } = {},
): Promise<PokecardexJaFillReport> {
  const prints =
    opts.prints ??
    listPokemonFaceGapTargets({
      languages: ["ja"],
      setIds: Object.keys(POKECARDEX_JA_SERIES),
    });
  const report: PokecardexJaFillReport = {
    prints: prints.length,
    tried: 0,
    written: 0,
    skipped: 0,
    failed: 0,
    unmapped: 0,
    assetsSynced: 0,
  };
  const fetchHtml = opts.fetchHtml ?? fetchPokecardexHtml;
  const downloadImage = opts.downloadImage ?? downloadScan;

  // Une page par série qui a encore un trou, aucune sinon.
  const ranksBySet = new Map<string, Map<string, string>>();
  for (const setId of new Set(prints.map((print) => print.setId))) {
    const code = POKECARDEX_JA_SERIES[setId];
    if (!code) continue;
    const html = await fetchHtml(`${POKECARDEX_ORIGIN}/series/jp/${code}`);
    if (html) ranksBySet.set(setId, scanRankByNumber(html));
  }

  const writtenKeys: string[] = [];
  await runJapaneseFaceBatch(
    prints,
    { concurrency: 4, onProgress: opts.onProgress },
    report,
    writtenKeys,
    async (print) => {
      const rank = ranksBySet
        .get(print.setId)
        ?.get(collectorNumber(print.localId));
      if (!rank) return "unmapped";
      const cardDir = pokemonPaperCardDir({
        setId: print.setId,
        lang: "ja",
        localId: print.localId,
        cardsRoot: opts.cardsRoot,
      });
      if (resolvePokemonArtFilename(cardDir, "ja")) return "skipped";
      const buf = await downloadImage(
        pokecardexJaScanUrl(POKECARDEX_JA_SERIES[print.setId]!, rank),
      );
      if (!buf) return "failed";
      writeJapaneseFace(
        cardDir,
        pokemonFaceFilename("pokecardex", "art", "jpg"),
        buf,
      );
      return "written";
    },
  );
  report.assetsSynced = syncWrittenJapaneseFaces(writtenKeys, opts.cardsRoot);
  return report;
}
