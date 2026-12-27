/**
 * Personnages, traits, sagas et noms cités, relevés dans le cardlist Bandai
 * que la Sync lit déjà (`data/dragonball/cg/sources/bandai-cardlist.json`).
 * Lu par les liens entre cartes (ADR-060).
 *
 * Rangé par série et par langue : une série en échec garde son relevé, et
 * chaque fait renvoie à la page de sa série.
 */
import { readJsonFileIfExists, writeJsonFile } from "@/lib/fs/jsonFile";
import { packSyncedSourcePath } from "@/lib/packPaths";

import { DBS_CG_PACK_ID } from "../indexStore";
import {
  dbsCgSeriesUrl,
  type DbsCardlistLocaleId,
  type DbsCardlistRelations,
  type DbsParsedCard,
} from "../parse/cardlist";

export type DbsCardlistSeries = {
  lang: DbsCardlistLocaleId;
  categoryId: string;
  url: string;
  observed: string;
  /** Par `printKey`. */
  cards: Record<string, DbsCardlistRelations>;
};

const ledgerPath = () =>
  packSyncedSourcePath(DBS_CG_PACK_ID, "bandai-cardlist.json");

const seriesId = (series: DbsCardlistSeries) =>
  `${series.lang}:${series.categoryId}`;

export function cardlistSeries(
  lang: DbsCardlistLocaleId,
  categoryId: string,
  parsed: readonly DbsParsedCard[],
  observed = new Date().toISOString(),
): DbsCardlistSeries {
  return {
    lang,
    categoryId,
    url: dbsCgSeriesUrl(lang, categoryId),
    observed,
    cards: Object.fromEntries(
      parsed.flatMap((card) =>
        card.relations ? [[card.printKey, card.relations]] : [],
      ),
    ),
  };
}

/** Une série relue remplace la sienne ; une série vide n'efface rien. */
export function mergeCardlistSeries(
  known: readonly DbsCardlistSeries[],
  read: readonly DbsCardlistSeries[],
): DbsCardlistSeries[] {
  const merged = new Map(known.map((series) => [seriesId(series), series]));
  for (const series of read) {
    if (Object.keys(series.cards).length) merged.set(seriesId(series), series);
  }
  return [...merged.values()];
}

export function readCardlistSeries(): DbsCardlistSeries[] {
  return (
    readJsonFileIfExists<{ series: DbsCardlistSeries[] }>(ledgerPath())
      ?.series ?? []
  );
}

export function saveCardlistSeries(read: readonly DbsCardlistSeries[]): void {
  if (!read.length) return;
  writeJsonFile(ledgerPath(), {
    series: mergeCardlistSeries(readCardlistSeries(), read),
  });
}
