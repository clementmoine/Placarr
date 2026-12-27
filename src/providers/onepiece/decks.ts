/**
 * Decks conseillés par Bandai (`/feature/deck/`), avec leurs quantités.
 * Relevé de la Sync dans `data/onepiece/sources/bandai-decks.json`, lu par les
 * liens entre cartes (ADR-060). Une page publiée ne change plus : seules les
 * nouvelles sont lues.
 */
import { load } from "cheerio";

import { sleep } from "@/lib/async";
import { readJsonFileIfExists, writeJsonFile } from "@/lib/fs/jsonFile";
import { fetchHtmlPage } from "@/lib/http/htmlPage";
import { packSyncedSourcePath } from "@/lib/packPaths";
import { throwIfJobAborted } from "@/lib/http/jobAbort";
import { elementLine } from "@/providers/shared/jsonLdHtml";

import { ONEPIECE_PACK_ID } from "./pack";

export const ONEPIECE_DECKS_URL =
  "https://en.onepiece-cardgame.com/feature/deck/";
const DELAY_MS = 1_000;

export type OnepieceDeck = {
  /** `001` : numéro de la page. */
  id: string;
  url: string;
  name: string;
  /** `2023-03-03`. */
  published: string | null;
  observed: string;
  cards: { number: string; quantity: number }[];
};

const ledgerPath = () =>
  packSyncedSourcePath(ONEPIECE_PACK_ID, "bandai-decks.json");

export function readOnepieceDecks(): OnepieceDeck[] {
  return (
    readJsonFileIfExists<{ decks: OnepieceDeck[] }>(ledgerPath())?.decks ?? []
  );
}

export function parseOnepieceDeckIds(html: string): string[] {
  return [
    ...new Set(
      [...html.matchAll(/href="[^"]*\bdeck_(\d+)\.php"/g)].map(
        (match) => match[1]!,
      ),
    ),
  ];
}

const deckUrl = (id: string) => `${ONEPIECE_DECKS_URL}deck_${id}.php`;

/** `null` si une seule carte n'a pas de numéro ou de quantité lisible. */
export function parseOnepieceDeck(
  html: string,
  id: string,
  observed: string,
): OnepieceDeck | null {
  const $ = load(html);
  const title = $(".pageTit").first();
  title.find("span").remove();
  const name = elementLine(title);
  const cards: OnepieceDeck["cards"] = [];
  const tiles = $(".deckCardlistCol .leaderCard a, .deckCardlistCol .cards a");
  for (const tile of tiles.toArray()) {
    const image = $(tile).find("img").first();
    const number = /\b([A-Z]+\d*-\d+)/.exec(
      `${image.attr("alt") ?? ""} ${image.attr("src") ?? ""}`,
    )?.[1];
    const quantity = Number(
      /^x(\d+)$/i.exec(elementLine($(tile).find("p")) ?? "")?.[1],
    );
    if (!number || !(quantity > 0)) return null;
    cards.push({ number, quantity });
  }
  if (!name || !cards.length) return null;
  const date = Date.parse(`${elementLine($(".pageTitDate").first())} UTC`);
  return {
    id,
    url: deckUrl(id),
    name,
    published: Number.isNaN(date)
      ? null
      : new Date(date).toISOString().slice(0, 10),
    observed,
    cards,
  };
}

export async function harvestOnepieceDecks(
  opts: { force?: boolean; delayMs?: number } = {},
): Promise<{ total: number; read: number; failed: number }> {
  const known = new Map(readOnepieceDecks().map((deck) => [deck.id, deck]));
  const list = await fetchHtmlPage(ONEPIECE_DECKS_URL);
  let read = 0;
  let failed = 0;
  for (const id of list ? parseOnepieceDeckIds(list) : []) {
    if (known.has(id) && !opts.force) continue;
    throwIfJobAborted();
    await sleep(opts.delayMs ?? DELAY_MS);
    const html = await fetchHtmlPage(deckUrl(id));
    const deck = html
      ? parseOnepieceDeck(html, id, new Date().toISOString())
      : null;
    if (!deck) {
      failed += 1;
      continue;
    }
    known.set(id, deck);
    read += 1;
  }
  if (read) {
    writeJsonFile(ledgerPath(), {
      decks: [...known.values()].sort((a, b) => a.id.localeCompare(b.id)),
    });
  }
  return { total: known.size, read, failed };
}
