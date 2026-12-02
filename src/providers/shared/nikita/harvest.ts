import {
  fetchNikitaCardlistHtml,
  NIKITA_TCG_DB_ORIGIN,
  nikitaCardlistPath,
} from "./cardlist";
import { writeJsonFile } from "@/lib/fs/jsonFile";

export async function harvestNikitaCardlist<T>(input: {
  game: string;
  parse: (html: string) => T[];
  outPath: string;
  extra?: Record<string, unknown>;
  serializeCards?: (cards: T[]) => unknown;
}): Promise<{ cards: T[]; outPath: string }> {
  const html = await fetchNikitaCardlistHtml(input.game);
  const cards = input.parse(html);
  writeJsonFile(input.outPath, {
    source: `tcg-db.nikita.jp/cardlist/${input.game}`,
    lang: "ja",
    observed: new Date().toISOString().slice(0, 10),
    url: `${NIKITA_TCG_DB_ORIGIN}${nikitaCardlistPath(input.game)}`,
    count: cards.length,
    ...input.extra,
    cards: input.serializeCards?.(cards) ?? cards,
  });
  return { cards, outPath: input.outPath };
}
