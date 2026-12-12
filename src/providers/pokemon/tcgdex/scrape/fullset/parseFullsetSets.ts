/**
 * Pokémon Fullset.fr parse — thin re-export over shared Fullset HTML parser.
 */
import {
  foldFullsetSetName,
  normalizeFullsetSetRef,
  parseFullsetSetsHtml,
  type FullsetSetRow,
  type FullsetSetsLedger,
} from "@/providers/shared/fullset/parseSets";

export type FullsetPokemonSetRow = FullsetSetRow;
export type FullsetPokemonSetsLedger = Omit<FullsetSetsLedger, "game"> & {
  game?: "pokemon";
};

export { foldFullsetSetName, normalizeFullsetSetRef };

export function parseFullsetPokemonSetsHtml(
  html: string,
): FullsetPokemonSetRow[] {
  return parseFullsetSetsHtml(html, "pokemon");
}
