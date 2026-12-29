/**
 * Titres que TCGdex publie faux (`curated/title-corrections.json`). Une
 * correction ne vaut que tant que la source porte l'erreur relevée.
 */
import path from "node:path";

import { readJsonFile } from "@/lib/fs/jsonFile";

type TitleCorrection = {
  lang: string;
  printKey: string;
  wrong: string;
  name: string;
};

let cache: readonly TitleCorrection[] | null = null;

export function listTitleCorrections(): readonly TitleCorrection[] {
  cache ??= readJsonFile<{ entries: TitleCorrection[] }>(
    path.join(
      process.cwd(),
      "src/providers/pokemon/tcgdex/curated/title-corrections.json",
    ),
  ).entries;
  return cache;
}

export function correctedTitle(
  printKey: string,
  lang: string,
  name: string,
): string {
  const fix = listTitleCorrections().find(
    (entry) =>
      entry.printKey === printKey &&
      entry.lang === lang &&
      entry.wrong === name,
  );
  return fix?.name ?? name;
}
