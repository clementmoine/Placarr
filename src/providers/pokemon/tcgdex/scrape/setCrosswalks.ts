/**
 * Crosswalks Pokémon : sets TCGdex ↔ séries PokéCardex / tuiles pkmcards /
 * sets pokemontcg.io (ADR-029). Le provider fournit les deux index et les indices ; le
 * rattachement est décidé par `providers/shared/setCrosswalk`.
 *
 * Indices = alias curés (`curated/sources/pokecardex-series.json`) et
 * abréviations officielles TCGdex. Ils départagent, ils ne prouvent rien.
 */
import { ensureTcgdexIndex } from "@/providers/pokemon/tcgdex/indexStore";
import { loadTcgdexSetLogoIndex } from "@/providers/pokemon/tcgdex/setLogos";
import {
  learnSetCrosswalk,
  reconcileCuratedCodes,
  type CrosswalkCatalogueSet,
  type CrosswalkHint,
  type SetCrosswalk,
} from "@/providers/shared/setCrosswalk/learnSetCrosswalk";
import {
  writeSetCrosswalk,
  type StoredSetCrosswalk,
} from "@/providers/shared/setCrosswalk/store";
import type { DbscardsIndexEntry } from "@/providers/shared/tcgcards/list";

import { POKEMON_PACK_ID } from "../../paths";
import { pkmcardsCrosswalkSourceSets } from "./pkmcards/crosswalk";
import { loadPokecardexSeriesAliases } from "./pokecardex/seriesCodes";
import {
  pokecardexCrosswalkSourceSets,
  readPokecardexSeriesIndex,
  type PokecardexSeriesIndex,
} from "./pokecardex/seriesIndex";
import {
  pokemontcgCrosswalkSourceSets,
  readPokemontcgCardIndex,
  type PokemontcgCardIndex,
} from "./pokemontcg/cardIndex";

export const POKECARDEX_CROSSWALK_SOURCE = "pokecardex";
export const PKMCARDS_CROSSWALK_SOURCE = "pkmcards";
export const POKEMONTCG_CROSSWALK_SOURCE = "pokemontcg";

/** Sets du catalogue avec leurs titres dans `lang` (sqlite SSOT). */
export function loadPokemonCatalogueSets(
  lang: string,
): CrosswalkCatalogueSet[] {
  const db = ensureTcgdexIndex();
  if (!db) return [];
  const rows = db
    .prepare(
      `SELECT LOWER(p.set_id) AS setId, p.local_id AS localId, t.name AS title
         FROM prints p
         JOIN print_titles t ON t.print_key = p.print_key AND t.lang = ?
        ORDER BY LOWER(p.set_id)`,
    )
    .all(lang.trim().toLowerCase()) as {
    setId: string;
    localId: string;
    title: string;
  }[];
  const bySet = new Map<
    string,
    CrosswalkCatalogueSet & { cards: { localId: string; title: string }[] }
  >();
  for (const row of rows) {
    const set = bySet.get(row.setId) ?? { setId: row.setId, cards: [] };
    set.cards.push({ localId: row.localId, title: row.title });
    bySet.set(row.setId, set);
  }
  return [...bySet.values()];
}

/** Abréviations officielles / localisées du logo index TCGdex. */
export function pokemonSetAbbrHints(): CrosswalkHint[] {
  const index = loadTcgdexSetLogoIndex();
  const hints: CrosswalkHint[] = [];
  for (const set of index?.sets ?? []) {
    for (const abbr of [set.officialAbbr, set.localizedAbbr]) {
      const code = abbr?.trim();
      if (code) hints.push({ setId: set.id.toLowerCase(), code });
    }
  }
  return hints;
}

function curatedHints(
  aliases: Readonly<Record<string, string>>,
): CrosswalkHint[] {
  return Object.entries(aliases).map(([setId, code]) => ({ setId, code }));
}

export type LearnedCrosswalk = {
  crosswalk: StoredSetCrosswalk;
  file: string | null;
};

/**
 * Apprend le crosswalk PokéCardex depuis l'index des séries déjà relu, le
 * confronte aux alias curés et le persiste. `null` sans index (cold start).
 */
export function learnPokecardexSetCrosswalk(
  opts: {
    lang?: string;
    index?: PokecardexSeriesIndex | null;
    catalogueSets?: readonly CrosswalkCatalogueSet[];
    aliases?: Readonly<Record<string, string>>;
    abbrHints?: readonly CrosswalkHint[];
    persist?: boolean;
  } = {},
): LearnedCrosswalk | null {
  const lang = (opts.lang ?? "fr").trim().toLowerCase();
  const index =
    opts.index === undefined ? readPokecardexSeriesIndex() : opts.index;
  if (!index || index.series.length === 0) return null;
  const aliases = opts.aliases ?? loadPokecardexSeriesAliases();
  const crosswalk = learnSetCrosswalk({
    sourceId: POKECARDEX_CROSSWALK_SOURCE,
    lang,
    observedAt: index.observedAt,
    sourceSets: pokecardexCrosswalkSourceSets(index),
    catalogueSets: opts.catalogueSets ?? loadPokemonCatalogueSets(lang),
    hints: [
      ...curatedHints(aliases),
      ...(opts.abbrHints ?? pokemonSetAbbrHints()),
    ],
  });
  const stored: StoredSetCrosswalk = {
    ...crosswalk,
    curated: reconcileCuratedCodes(crosswalk, aliases),
  };
  const file =
    opts.persist === false ? null : writeSetCrosswalk(POKEMON_PACK_ID, stored);
  return { crosswalk: stored, file };
}

/** Apprend le crosswalk pkmcards depuis l'index de tuiles d'une langue. */
export function learnPkmcardsSetCrosswalk(opts: {
  entries: readonly DbscardsIndexEntry[];
  lang?: string;
  observedAt?: string;
  catalogueSets?: readonly CrosswalkCatalogueSet[];
  abbrHints?: readonly CrosswalkHint[];
  persist?: boolean;
}): LearnedCrosswalk | null {
  const lang = (opts.lang ?? "fr").trim().toLowerCase();
  const sourceSets = pkmcardsCrosswalkSourceSets(opts.entries, lang);
  if (sourceSets.length === 0) return null;
  const crosswalk: SetCrosswalk = learnSetCrosswalk({
    sourceId: PKMCARDS_CROSSWALK_SOURCE,
    lang,
    observedAt: opts.observedAt ?? new Date().toISOString(),
    sourceSets,
    catalogueSets: opts.catalogueSets ?? loadPokemonCatalogueSets(lang),
    hints: opts.abbrHints ?? pokemonSetAbbrHints(),
  });
  const file =
    opts.persist === false
      ? null
      : writeSetCrosswalk(POKEMON_PACK_ID, crosswalk);
  return { crosswalk, file };
}

/** Apprend le crosswalk pokemontcg.io (cartes anglaises) depuis son index. */
export function learnPokemontcgSetCrosswalk(
  opts: {
    index?: PokemontcgCardIndex | null;
    catalogueSets?: readonly CrosswalkCatalogueSet[];
    abbrHints?: readonly CrosswalkHint[];
    persist?: boolean;
  } = {},
): LearnedCrosswalk | null {
  const index =
    opts.index === undefined ? readPokemontcgCardIndex() : opts.index;
  if (!index || index.sets.length === 0) return null;
  const crosswalk = learnSetCrosswalk({
    sourceId: POKEMONTCG_CROSSWALK_SOURCE,
    lang: index.lang,
    observedAt: index.observedAt,
    sourceSets: pokemontcgCrosswalkSourceSets(index),
    catalogueSets: opts.catalogueSets ?? loadPokemonCatalogueSets(index.lang),
    hints: opts.abbrHints ?? pokemonSetAbbrHints(),
  });
  const file =
    opts.persist === false
      ? null
      : writeSetCrosswalk(POKEMON_PACK_ID, crosswalk);
  return { crosswalk, file };
}
