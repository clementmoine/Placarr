/**
 * Liste narutocards.ca de Kayou, refaite par la Sync :
 * `data/naruto/kayou/sources/narutocards-kayou-checklist.json`.
 *
 * L'accueil du site annonce chaque série et son nombre de cartes : une page de
 * série n'est relue que si ce nombre a changé depuis la dernière lecture.
 */
import { load } from "cheerio";

import { sleep } from "@/lib/async";
import {
  defineSyncedLists,
  mergeListRows,
  syncedList,
} from "@/providers/shared/syncedLists";

import {
  canonicalizeKayouNumber,
  type KayouChecklist,
  type KayouChecklistCard,
  type KayouChecklistSet,
} from "../identity";
import { NARUTO_KAYOU_PACK_ID } from "../pack";
import { kayouPrintKey } from "../printKey";
import { fetchText } from "./fetchText";

const NARUTOCARDS_ORIGIN = "https://www.narutocards.ca";
export const NARUTOCARDS_CHECKLIST_FILE = "narutocards-kayou-checklist.json";
const PAGE_DELAY_MS = 700;

/** Série de la liste, avec le nombre annoncé lors de sa dernière lecture. */
type NarutocardsSet = KayouChecklistSet & { siteCardCount?: number };

export type NarutocardsSetTile = {
  slug: string;
  title: string;
  cardCount: number;
};

/** Séries Kayou annoncées par l'accueil, avec leur nombre de cartes. */
export function parseNarutocardsSetTiles(html: string): NarutocardsSetTile[] {
  const $ = load(html);
  const tiles = new Map<string, NarutocardsSetTile>();
  $('a[href^="/sets/kayou/"]').each((_, node) => {
    const slug = $(node).attr("href")!.split("/").pop()!;
    const [title, count] = $(node)
      .find("p")
      .toArray()
      .map((p) => $(p).text().trim());
    const cardCount = Number(
      /^([\d,]+)/.exec(count ?? "")?.[1]?.replace(/,/g, ""),
    );
    if (title && Number.isFinite(cardCount)) {
      tiles.set(slug, { slug, title, cardCount });
    }
  });
  return [...tiles.values()];
}

/** `kayou-t2-w9` → `t2w9` : le code de série du catalogue. */
export function narutocardsSetCode(slug: string): string {
  return slug.replace(/^kayou-/, "").replace(/-/g, "");
}

type NarutocardsRow = {
  cardNumber?: string;
  name?: string;
  rarity?: string | null;
  artworkUrl?: string | null;
};

/**
 * Cartes d'une page de série, lues dans les données que la page embarque. Une
 * carte listée dans deux langues garde l'image chinoise en premier, les autres
 * en repli.
 */
export function parseNarutocardsSetCards(html: string): KayouChecklistCard[] {
  const byNumber = new Map<string, KayouChecklistCard>();
  const data = html.replace(/\\"/g, '"');
  for (const [raw] of data.matchAll(/\{"id":"[^{}]*"cardNumber":[^{}]*\}/g)) {
    let row: NarutocardsRow;
    try {
      row = JSON.parse(raw) as NarutocardsRow;
    } catch {
      continue;
    }
    const printed = row.cardNumber?.trim();
    const name = row.name?.trim();
    if (!printed || !name) continue;
    const number = printed.toLowerCase().replace(/-/g, ".");
    const face = row.artworkUrl?.trim() || null;
    const known = byNumber.get(number);
    if (!known) {
      byNumber.set(number, {
        printed,
        number,
        name,
        rarity: row.rarity?.trim() || null,
        faceUrl: face,
      });
      continue;
    }
    const faces = [known.faceUrl, ...(known.faceUrlAlternates ?? []), face]
      .filter((url): url is string => Boolean(url))
      .sort((a, b) => Number(/-ZH\./.test(b)) - Number(/-ZH\./.test(a)));
    const [first, ...others] = [...new Set(faces)];
    byNumber.set(number, {
      ...known,
      faceUrl: first ?? null,
      ...(others.length ? { faceUrlAlternates: others } : {}),
    });
  }
  return [...byNumber.values()];
}

export async function refreshNarutocardsChecklist(
  previous: KayouChecklist | null,
  deps: { read?: (url: string) => Promise<string>; delayMs?: number } = {},
): Promise<KayouChecklist | null> {
  const read = deps.read ?? fetchText;
  const tiles = parseNarutocardsSetTiles(await read(`${NARUTOCARDS_ORIGIN}/`));
  if (tiles.length === 0) return null;
  const known = new Map(
    previous?.sets.map((set: NarutocardsSet) => [set.slug, set]),
  );
  const sets: NarutocardsSet[] = [];
  const failed: string[] = [];
  for (const tile of tiles) {
    const before = known.get(tile.slug);
    const url = `${NARUTOCARDS_ORIGIN}/sets/kayou/${tile.slug}`;
    const code = narutocardsSetCode(tile.slug);
    let cards = before?.cards ?? [];
    let siteCardCount = before?.siteCardCount ?? cards.length;
    if (tile.cardCount !== siteCardCount) {
      await sleep(deps.delayMs ?? PAGE_DELAY_MS);
      try {
        const listed = parseNarutocardsSetCards(await read(url));
        if (tile.cardCount > 0 && listed.length === 0) {
          throw new Error(`page ${tile.slug} sans carte lisible`);
        }
        // Un numéro sans clé de tirage (`NR-SE-001 EX/777`, exemplaire
        // numéroté) n'est pas une carte de plus.
        const usable = listed.filter((card) =>
          kayouPrintKey(code, canonicalizeKayouNumber(card.number)),
        );
        cards = mergeListRows(cards, usable, (card) => card.number);
        siteCardCount = tile.cardCount;
      } catch (err) {
        failed.push(tile.slug);
        if (failed.length >= 3) throw err;
      }
    }
    sets.push({
      slug: tile.slug,
      code,
      label: `KAYOU ${tile.title}`,
      url,
      siteCardCount,
      cards,
    });
  }
  return {
    ...previous,
    source: "narutocards.ca — Kayou set pages",
    url: `${NARUTOCARDS_ORIGIN}/`,
    observed: new Date().toISOString().slice(0, 10),
    sets: mergeListRows(previous?.sets, sets, (set) => set.slug),
  };
}

export const narutoKayouLists = defineSyncedLists(NARUTO_KAYOU_PACK_ID, [
  syncedList<KayouChecklist>({
    file: NARUTOCARDS_CHECKLIST_FILE,
    label: "narutocards.ca Kayou",
    url: `${NARUTOCARDS_ORIGIN}/`,
    refresh: (previous) => refreshNarutocardsChecklist(previous),
  }),
]);
