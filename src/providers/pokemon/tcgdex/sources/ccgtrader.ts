/**
 * CCG Trader — index des sets Pokémon, source secondaire de TCGdex.
 * TCGdex a déjà nom, date et série de chaque set : ici, CCG Trader sert de
 * contrôle croisé (sets qu'il connaît et que le catalogue n'a pas).
 */
import { titleComparisonKey } from "@/lib/text/fold";
import { syncCcgtraderSetIndex } from "@/providers/shared/ccgtrader/setIndex";

import { POKEMON_PACK_ID } from "../../paths";
import { tcgdexSetNames } from "../indexStore";
import ledger from "../curated/sources/ccgtrader.json";

export const POKEMON_CCGTRADER_URL_TITLE = ledger.api.urlTitle;

/** Étape de Sync : rapproche les sets CCG Trader des sets TCGdex (noms EN). */
export async function syncPokemonCcgtraderSets(opts?: {
  signal?: AbortSignal;
  offline?: boolean;
}) {
  const codeByName = new Map<string, string>();
  for (const set of tcgdexSetNames("en")) {
    codeByName.set(titleComparisonKey(set.name), set.id);
  }
  return syncCcgtraderSetIndex({
    packId: POKEMON_PACK_ID,
    urlTitle: POKEMON_CCGTRADER_URL_TITLE,
    codeOf: (set) => codeByName.get(titleComparisonKey(set.name)) ?? null,
    signal: opts?.signal,
    offline: opts?.offline,
  });
}
