/**
 * Liste narutocards.ca de Kayou, refaite par la Sync :
 * `data/naruto/kayou/sources/narutocards-kayou-checklist.json`.
 *
 * La page des séries annonce chacune et son nombre de cartes : une page de série
 * n'est relue que si ce nombre a changé depuis la dernière lecture.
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
  kayouOfficialIdToPrint,
  type KayouChecklist,
  type KayouChecklistCard,
  type KayouChecklistSet,
} from "../identity";
import { NARUTO_KAYOU_PACK_ID } from "../pack";
import { kayouPrintKey } from "../printKey";
import { fetchText } from "./fetchText";

const NARUTOCARDS_ORIGIN = "https://www.narutocards.ca";
export const NARUTOCARDS_CHECKLIST_FILE = "narutocards-kayou-checklist.json";
const NARUTOCARDS_SETS_URL = `${NARUTOCARDS_ORIGIN}/sets`;
const PAGE_DELAY_MS = 700;
/** Un blister ne contient que des cartes d'autres séries. */
const REPACK_SLUG_RE = /blister/;
/** Une promo garde son numéro quelle que soit la boîte où elle est glissée. */
const PROMO_NUMBER_RE = /(?:^|\.)pr\.\d/;

/** Série de la liste, avec le nombre annoncé lors de sa dernière lecture. */
type NarutocardsSet = KayouChecklistSet & { siteCardCount?: number };

export type NarutocardsSetTile = {
  slug: string;
  title: string;
  /** `null` : le site ne dit pas combien de cartes la série compte. */
  cardCount: number | null;
};

/** Séries Kayou annoncées par la page des séries, avec leur nombre de cartes. */
export function parseNarutocardsSetTiles(html: string): NarutocardsSetTile[] {
  const $ = load(html);
  const tiles = new Map<string, NarutocardsSetTile>();
  $('a[href^="/sets/kayou/"]').each((_, node) => {
    const slug = $(node).attr("href")!.split("/").pop()!;
    const name = $(node)
      .find("strong")
      .text()
      .trim()
      .replace(/^KAYOU\s+/i, "")
      .replace(/ · /g, " — ");
    if (!name) return;
    // `Wave 1 · 82 cards`, `143 cards · Partial checklist` ou une phrase.
    const [, part, count] =
      /^(?:(.+?) · )?([\d,]+) cards/.exec(
        $(node).find("small").text().trim(),
      ) ?? [];
    tiles.set(slug, {
      slug,
      title: part ? `${name} — ${part}` : name,
      cardCount: count ? Number(count.replace(/,/g, "")) : null,
    });
  });
  return [...tiles.values()];
}

/** `kayou-t2-w9` → `t2w9`, `kayou-zh-live` → `live` : le code du catalogue. */
export function narutocardsSetCode(slug: string): string {
  return slug.replace(/^kayou-(?:zh-)?/, "").replace(/-/g, "");
}

type NarutocardsRow = {
  cardNumber?: string;
  name?: string;
  rarity?: string | null;
  artworkUrl?: string | null;
  language?: string | null;
};

/**
 * Cartes d'une page de série, lues dans les données que la page embarque. Une
 * carte listée dans deux langues garde l'image chinoise en premier, les autres
 * en repli. `◇` (version Shining) devient le suffixe `s` quand la même page a
 * aussi le numéro sans lui ; seul, il ne distingue rien.
 */
export function parseNarutocardsSetCards(html: string): KayouChecklistCard[] {
  const rows: NarutocardsRow[] = [];
  const data = html.replace(/\\"/g, '"');
  for (const [raw] of data.matchAll(/\{"id":"[^{}]*"cardNumber":[^{}]*\}/g)) {
    try {
      rows.push(JSON.parse(raw) as NarutocardsRow);
    } catch {
      // Un bloc coupé n'est pas une carte.
    }
  }
  const printedNumbers = new Set(rows.map((row) => row.cardNumber?.trim()));
  // Tri stable : la version chinoise d'une carte passe devant.
  rows.sort(
    (a, b) => Number(b.language === "ZH") - Number(a.language === "ZH"),
  );

  const byNumber = new Map<string, KayouChecklistCard>();
  for (const row of rows) {
    const printed = row.cardNumber?.trim();
    const name = row.name?.trim();
    if (!printed || !name) continue;
    const plain = printed.replace(/◇/g, "");
    const shining = plain !== printed && printedNumbers.has(plain);
    const number = `${plain.toLowerCase().replace(/-/g, ".")}${shining ? "s" : ""}`;
    const face = row.artworkUrl?.trim()
      ? new URL(row.artworkUrl.trim(), NARUTOCARDS_ORIGIN).href
      : null;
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
    const faces = [known.faceUrl, ...(known.faceUrlAlternates ?? []), face];
    const [first, ...others] = new Set(
      faces.filter((url): url is string => Boolean(url)),
    );
    byNumber.set(number, {
      ...known,
      faceUrl: first ?? null,
      ...(others.length ? { faceUrlAlternates: others } : {}),
    });
  }
  return [...byNumber.values()];
}

/** Une carte de cette page est-elle un tirage que cette liste doit apporter ? */
function isOwnCard(code: string, card: KayouChecklistCard): boolean {
  // L'éditeur publie lui-même ses éditions anglaises : sa liste fait foi.
  if (kayouOfficialIdToPrint(card.printed)) return false;
  const number = canonicalizeKayouNumber(card.number);
  if (PROMO_NUMBER_RE.test(number) && !code.includes("promo")) return false;
  // Un numéro sans clé de tirage (`NR-SE-001 EX/777`, exemplaire numéroté)
  // n'est pas une carte de plus.
  return kayouPrintKey(code, number) !== null;
}

export async function refreshNarutocardsChecklist(
  previous: KayouChecklist | null,
  deps: { read?: (url: string) => Promise<string>; delayMs?: number } = {},
): Promise<KayouChecklist | null> {
  const read = deps.read ?? fetchText;
  const tiles = parseNarutocardsSetTiles(
    await read(NARUTOCARDS_SETS_URL),
  ).filter((tile) => !REPACK_SLUG_RE.test(tile.slug));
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
    let siteCardCount = before?.siteCardCount;
    // Sans nombre annoncé, une série est lue une seule fois.
    if (
      tile.cardCount === null
        ? siteCardCount === undefined
        : tile.cardCount !== (siteCardCount ?? cards.length)
    ) {
      await sleep(deps.delayMs ?? PAGE_DELAY_MS);
      try {
        const listed = parseNarutocardsSetCards(await read(url));
        if (tile.cardCount !== 0 && listed.length === 0) {
          throw new Error(`page ${tile.slug} sans carte lisible`);
        }
        const usable = listed.filter((card) => isOwnCard(code, card));
        cards = mergeListRows(cards, usable, (card) =>
          canonicalizeKayouNumber(card.number),
        );
        siteCardCount = tile.cardCount ?? listed.length;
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
    url: NARUTOCARDS_SETS_URL,
    observed: new Date().toISOString().slice(0, 10),
    sets: mergeListRows(previous?.sets, sets, (set) => set.slug),
  };
}

export const narutoKayouLists = defineSyncedLists(NARUTO_KAYOU_PACK_ID, [
  syncedList<KayouChecklist>({
    file: NARUTOCARDS_CHECKLIST_FILE,
    label: "narutocards.ca Kayou",
    url: NARUTOCARDS_SETS_URL,
    refresh: (previous) => refreshNarutocardsChecklist(previous),
  }),
]);
