/**
 * Requêtes de recherche apprises d'une première passe (catalogues locaux) :
 * le titre canonique de l'objet et son titre dans la région préférée.
 *
 * Elles s'ajoutent **après** les requêtes tirées du nom saisi, pour toutes les
 * sources qui cherchent par titre : un catalogue anglophone qui ne connaît pas
 * « Professeur Layton et la boîte de Pandore » trouve « Professor Layton and
 * the Diabolical Box ». Le titre mondial (`wor`) aussi : quand la source a
 * retenu le titre régional (« Alexandra Ledermann 2 : … »), c'est sous lui
 * (« Petz - Horsez 2 ») qu'un catalogue international connaît l'objet. Les
 * titres des autres régions ne sont pas des requêtes utiles (ils restent dans
 * le MatchContext pour la notation). Bornées : une
 * source essaie ses requêtes une par une jusqu'au premier résultat.
 */
import { regionRank, resolveLocaleRegion } from "@/core/locale/preference";
import { textMatchKey } from "@/lib/text/fold";

export const MAX_LEARNED_LOOKUP_TITLES = 3;

type LearnedSource = {
  title?: string | null;
  aliases?: readonly string[] | null;
  regionalTitles?: Array<{
    text?: string | null;
    region?: string | null;
  }> | null;
};

export function learnedLookupTitles(
  sources: readonly LearnedSource[],
  existingQueries: readonly string[],
): string[] {
  const seen = new Set(existingQueries.map(textMatchKey).filter(Boolean));
  const out: string[] = [];
  const add = (raw: string | null | undefined) => {
    const title = raw?.trim();
    if (!title || out.length >= MAX_LEARNED_LOOKUP_TITLES) return;
    const key = textMatchKey(title);
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push(title);
  };
  for (const source of sources) {
    add(source.title);
    for (const regional of source.regionalTitles ?? []) {
      // La région préférée (rang 0 de `core/locale`) et le titre mondial.
      if (
        regional.region &&
        (regionRank(regional.region) === 0 ||
          resolveLocaleRegion(regional.region) === "wor")
      ) {
        add(regional.text);
      }
    }
  }
  // Explicit aliases are useful search terms once the source has matched the
  // item. Prioritize canonical and regional titles across all sources first.
  for (const source of sources) {
    for (const alias of source.aliases ?? []) add(alias);
  }
  return out;
}
