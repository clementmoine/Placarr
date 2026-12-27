/**
 * Date de sortie des séries que Fullset.fr et CCG Trader ne donnent pas. Leur
 * code est une redirection de Yugipedia vers la page de la série ; le préfixe
 * imprimé qu'elle déclare confirme que c'est la bonne.
 */
import { readJsonFileIfExists, writeJsonFile } from "@/lib/fs/jsonFile";
import { packSyncedSourcePath } from "@/lib/packPaths";
import { parseReleaseDate } from "@/lib/text/dates";

import { YUGIOH_PACK_ID } from "../pack";
import { readYugipediaPages, yugipediaUrl } from "./yugipedia";

const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const TITLES_PER_CALL = 50;
/** Régions du TCG ; `en` y est l'édition mondiale. */
const TCG_DATE = /^(?:en|na|eu|oc|fr)_release_date$/;
const PREFIX = /^(?:\w{2}_)?prefix$/;

export type YugipediaSetDates = Record<
  string,
  { date: string | null; url: string | null; observed: string }
>;

const sourcePath = () =>
  packSyncedSourcePath(YUGIOH_PACK_ID, "yugipedia-sets.json");
export const readYugipediaSetDates = () =>
  readJsonFileIfExists<YugipediaSetDates>(sourcePath()) ?? {};

export function parseYugipediaSetDate(
  code: string,
  wikitext: string,
): string | null {
  const fields = [
    ...wikitext
      .replace(/<!--[\s\S]*?-->/g, "")
      .matchAll(/^\s*\|\s*(\w+)\s*=[ \t]*([^\n]*)$/gm),
  ].map(([, name, value]) => [name!, value!.trim()] as const);
  const isSet = fields.some(
    ([name, value]) =>
      PREFIX.test(name) && value.split("-")[0] === code.toUpperCase(),
  );
  if (!isSet) return null;
  const dates = fields.flatMap(([name, value]) =>
    TCG_DATE.test(name) ? (parseReleaseDate(value) ?? []) : [],
  );
  // « August 2026 » ne date pas une série au jour près.
  return dates.filter((date) => date.length === 10).sort()[0] ?? null;
}

export async function syncYugipediaSetDates(
  codes: readonly string[],
): Promise<YugipediaSetDates> {
  const known = readYugipediaSetDates();
  const due = codes.filter((code) => {
    const observed = known[code]?.observed;
    return !observed || Date.now() - Date.parse(observed) > MAX_AGE_MS;
  });
  for (let i = 0; i < due.length; i += TITLES_PER_CALL) {
    const batch = due.slice(i, i + TITLES_PER_CALL);
    const pages = await readYugipediaPages(
      batch.map((code) => code.toUpperCase()),
    );
    const observed = new Date().toISOString();
    for (const code of batch) {
      const page = pages.get(code.toUpperCase());
      const date = page ? parseYugipediaSetDate(code, page.text) : null;
      known[code] = {
        date,
        url: date ? yugipediaUrl(page!.title) : null,
        observed,
      };
    }
  }
  if (due.length) writeJsonFile(sourcePath(), known);
  return known;
}
