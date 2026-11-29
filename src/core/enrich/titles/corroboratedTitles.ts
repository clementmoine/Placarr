/**
 * Titre complet corroboré par plusieurs sources indépendantes.
 *
 * Un nom saisi court (« Alexandra Ledermann 2 ») ne justifie pas, à lui seul,
 * un sous-titre que la recherche n'a pas demandé : le contrôle résiduel le
 * refuse, à raison (« Pokémon » ≠ « Pokémon: Mystery Dungeon »). Mais quand au
 * moins deux sources distinctes donnent le **même** titre complet, qui commence
 * par le nom demandé, et qu'aucune autre ne propose une autre suite, ce titre
 * devient un nom d'alignement, comme les noms connus du code-barres.
 *
 * Règle de consensus, sans liste de mots ni source privilégiée.
 */

export const MIN_CORROBORATING_SOURCES = 2;

type TitledResult = {
  providerId: string;
  title?: string | null;
};

function titleKey(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function corroboratedExtendedTitles(
  requestedName: string,
  results: readonly TitledResult[],
): string[] {
  const requestKey = titleKey(requestedName);
  if (!requestKey) return [];

  // Titres qui prolongent le nom demandé (au mot près), par clé normalisée.
  const groups = new Map<string, { title: string; providers: Set<string> }>();
  for (const result of results) {
    const title = result.title?.trim();
    if (!title) continue;
    const key = titleKey(title);
    if (!key.startsWith(`${requestKey} `)) continue;
    const group = groups.get(key) ?? { title, providers: new Set<string>() };
    group.providers.add(result.providerId);
    groups.set(key, group);
  }

  // Une autre suite proposée ailleurs contredit le consensus.
  if (groups.size !== 1) return [];
  const [group] = groups.values();
  return group.providers.size >= MIN_CORROBORATING_SOURCES ? [group.title] : [];
}
