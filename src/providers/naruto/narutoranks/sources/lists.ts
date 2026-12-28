/**
 * Checklists de Ninja Ranks, refaites par la Sync : la feuille officielle
 * Inkworks (juin 2006, conservée par le Wayback) et les deux promos que
 * nslists.com ajoute.
 *
 * Les grilles d'images (AnimeCollection) sont relues par l'étape `faces`.
 */
import { load } from "cheerio";

import { readJsonFileIfExists } from "@/lib/fs/jsonFile";
import { httpGet } from "@/lib/http/httpClient";
import { responseBodyText } from "@/lib/http/bodyText";
import { SAFARI_USER_AGENT } from "@/lib/http/userAgents";
import {
  defineSyncedLists,
  mergeListRows,
  syncedList,
} from "@/providers/shared/syncedLists";
import { waybackRawUrl } from "@/providers/shared/wayback/waybackRawUrl";

import { narutoRanksSourcePath, NARUTO_RANKS_PACK_ID } from "../pack";

export const INKWORKS_CHECKLIST_FILE = "inkworks-checklist.json";
export const SUPPLEMENTAL_PROMOS_FILE = "supplemental-promos-checklist.json";

const INKWORKS_CHECKLIST_URL =
  "http://inkworks.com/products/naruto/ninjaranks/narutocklist.htm";
const INKWORKS_CHECKLIST_CAPTURE = waybackRawUrl(
  "20060624043930",
  INKWORKS_CHECKLIST_URL,
);
const NSLISTS_URL = "https://nslists.com/narutonr.htm";

export type InkworksChecklistCard = {
  printed: string;
  setCode: string;
  number: string;
  name: string;
  rarity?: string;
};

export type InkworksChecklist = {
  source: string;
  wayback: string;
  observed?: string;
  cards: InkworksChecklistCard[];
};

export type SupplementalChecklist = {
  source: string;
  observed?: string;
  cards: InkworksChecklistCard[];
};

/** Séries à préfixe de la feuille, avec leur nom d'éditeur. */
const INSERT_SETS: Readonly<Record<string, string>> = {
  ff: "Friends and Foes",
  sd: "Super Deformed",
  nw: "Ninja Warriors",
  bl: "Box Loader",
  pn: "Promo",
};

/** `1`, `FF-1`, `PN-i` → la carte ; `null` = pas un numéro de cette ligne. */
function cardFromPrinted(
  printed: string,
  name: string,
): InkworksChecklistCard | null {
  const match = /^(?:([A-Z]{2})-?)?([A-Z]*\d+|[A-Z]{1,2})$/i.exec(printed);
  if (!match || !name) return null;
  const prefix = match[1]?.toLowerCase();
  const rarity = prefix ? INSERT_SETS[prefix] : undefined;
  if (prefix ? !rarity : !/^\d+$/.test(match[2]!)) return null;
  const number = match[2]!.toLowerCase();
  return {
    printed,
    setCode: prefix ?? "nr",
    number: /^\d+$/.test(number) ? number.padStart(4, "0") : number,
    name,
    ...(rarity ? { rarity } : {}),
  };
}

const cellText = (text: string): string => text.replace(/\s+/g, " ").trim();

export function parseInkworksChecklist(html: string): InkworksChecklistCard[] {
  const $ = load(html);
  const cards = new Map<string, InkworksChecklistCard>();
  $("tr").each((_, row) => {
    const cells = $(row)
      .children("td")
      .toArray()
      .map((cell) => cellText($(cell).text()));
    for (let i = 0; i + 1 < cells.length; i++) {
      const card = cardFromPrinted(cells[i]!, cells[i + 1]!);
      if (card) cards.set(card.printed, card);
    }
  });
  return [...cards.values()];
}

/** `PN-SD2006  Naruto (San Diego Comic Con)` : l'occasion nomme la promo. */
export function parseNslistsPromos(html: string): InkworksChecklistCard[] {
  const out: InkworksChecklistCard[] = [];
  for (const [, printed, label] of load(html)
    .root()
    .text()
    .matchAll(/^(PN-\w+)[ \t]+(.+)$/gm)) {
    const occasion = /\(([^()[\]]+)\)\s*$/.exec(label!)?.[1];
    const card = cardFromPrinted(printed!, cellText(occasion ?? label!));
    if (card) out.push(card);
  }
  return out;
}

const rowKey = (card: InkworksChecklistCard): string =>
  `${card.setCode}:${card.number}`;

async function fetchPage(url: string): Promise<string> {
  const res = await httpGet<ArrayBuffer>(url, {
    headers: { "User-Agent": SAFARI_USER_AGENT },
    responseType: "arraybuffer",
    timeout: 60_000,
    validateStatus: (status) => status === 200,
  });
  return responseBodyText(res.data, "windows-1252");
}

type FetchPage = (url: string) => Promise<string>;
const today = (): string => new Date().toISOString().slice(0, 10);

export async function refreshInkworksChecklist(
  previous: InkworksChecklist | null,
  read: FetchPage = fetchPage,
): Promise<InkworksChecklist | null> {
  const cards = parseInkworksChecklist(await read(INKWORKS_CHECKLIST_CAPTURE));
  if (cards.length === 0) return null;
  return {
    ...previous,
    source: INKWORKS_CHECKLIST_URL,
    wayback: INKWORKS_CHECKLIST_CAPTURE,
    observed: today(),
    cards: mergeListRows(previous?.cards, cards, rowKey),
  };
}

export async function refreshSupplementalPromos(
  previous: SupplementalChecklist | null,
  official: readonly InkworksChecklistCard[],
  read: FetchPage = fetchPage,
): Promise<SupplementalChecklist | null> {
  const listed = parseNslistsPromos(await read(NSLISTS_URL));
  if (listed.length === 0) return null;
  // Un nom déjà relevé sur la carte vaut mieux que l'occasion décrite.
  const known = new Set([...official, ...(previous?.cards ?? [])].map(rowKey));
  return {
    ...previous,
    source: NSLISTS_URL,
    observed: today(),
    cards: mergeListRows(
      previous?.cards,
      listed.filter((card) => !known.has(rowKey(card))),
      rowKey,
    ),
  };
}

export const narutoRanksLists = defineSyncedLists(NARUTO_RANKS_PACK_ID, [
  syncedList<InkworksChecklist>({
    file: INKWORKS_CHECKLIST_FILE,
    label: "Inkworks Ninja Ranks (Wayback)",
    url: INKWORKS_CHECKLIST_CAPTURE,
    refresh: (previous) => refreshInkworksChecklist(previous),
  }),
  syncedList<SupplementalChecklist>({
    file: SUPPLEMENTAL_PROMOS_FILE,
    label: "nslists Ninja Ranks",
    url: NSLISTS_URL,
    refresh: (previous) =>
      refreshSupplementalPromos(
        previous,
        readJsonFileIfExists<InkworksChecklist>(
          narutoRanksSourcePath(INKWORKS_CHECKLIST_FILE),
        )?.cards ?? [],
      ),
  }),
]);
