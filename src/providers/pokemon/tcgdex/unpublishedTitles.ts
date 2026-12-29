/**
 * Titres que TCGdex publie dans une langue où la carte n'a jamais existé
 * (`curated/unpublished-titles.json`). Retirés de cette langue seulement : la
 * carte reste au catalogue dans les autres, sous la même clé.
 */
import path from "node:path";

import { readJsonFile } from "@/lib/fs/jsonFile";

type UnpublishedTitle = { lang: string; setId: string; localId: string };

let cache: ReadonlyMap<string, UnpublishedTitle> | null = null;

const keyOf = (title: UnpublishedTitle) =>
  [title.lang, title.setId, title.localId]
    .map((part) => part.trim().toLowerCase())
    .join("|");

function unpublishedTitles(): ReadonlyMap<string, UnpublishedTitle> {
  if (cache) return cache;
  const { entries } = readJsonFile<{
    entries: { lang: string; setId: string; localIds: string[] }[];
  }>(
    path.join(
      process.cwd(),
      "src/providers/pokemon/tcgdex/curated/unpublished-titles.json",
    ),
  );
  cache = new Map(
    entries
      .flatMap(({ lang, setId, localIds }) =>
        localIds.map((localId) => ({ lang, setId, localId })),
      )
      .map((title) => [keyOf(title), title]),
  );
  return cache;
}

export function listUnpublishedTitles(): UnpublishedTitle[] {
  return [...unpublishedTitles().values()];
}

export function isUnpublishedTitle(title: UnpublishedTitle): boolean {
  return unpublishedTitles().has(keyOf(title));
}

/** Combien de cartes du set l'API annonce à tort dans cette langue. */
export function unpublishedTitleCount(setId: string, lang: string): number {
  const set = setId.trim().toLowerCase();
  const language = lang.trim().toLowerCase();
  return listUnpublishedTitles().filter(
    (title) => title.lang === language && title.setId.toLowerCase() === set,
  ).length;
}
