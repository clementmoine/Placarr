/**
 * Jetons (TK-###) et Merit Cards (MC-###) Masters absents du cardlist Bandai —
 * comblés depuis `dbscards-{fr,en}.json` déjà moissonné.
 *
 * Bandai n'expose aucune série « Jeton » dans `category_exp` ; dbscards porte
 * TK-01… (Jeton Ombre, …) avec faces. Sans ce merge, le catalogue ignore les
 * jetons physiques que le joueur a en main. Les Merit Cards, remises en
 * tournoi, manquaient de même alors que leur sachet les cite.
 */
import { existsSync } from "node:fs";

import { dbscardsIndexPath } from "@/providers/shared/tcgcards/scrapeList";
import type { DbscardsIndexEntry } from "@/providers/shared/tcgcards/list";

import type { DbsParsedCard } from "../parse/cardlist";
import {
  dbsPrintKey,
  formatDbsCollectorNumber,
  parseDbsCollectorNumber,
} from "../identity";
import { DBS_CG_PACK_ID } from "../indexStore";
import { readJsonFile } from "@/lib/fs/jsonFile";

const DBSCARDS_ORIGIN = "https://www.dbscards.fr";

type OffListFamily = Pick<DbsParsedCard, "rarity"> & {
  fr: Pick<DbsParsedCard, "setName" | "cardType">;
  en: Pick<DbsParsedCard, "setName" | "cardType">;
};

/** Familles que dbscards numérote et que Bandai ne liste pas. */
const OFF_LIST_FAMILIES: Readonly<Record<string, OffListFamily>> = {
  tk: {
    rarity: "Token",
    fr: { setName: "Jetons", cardType: "JETON" },
    en: { setName: "Tokens", cardType: "TOKEN" },
  },
  // Sorties en anglais seulement : pas de nom français à leur prêter.
  mc: {
    rarity: null,
    fr: { setName: "Merit Cards", cardType: "MERIT CARD" },
    en: { setName: "Merit Cards", cardType: "MERIT CARD" },
  },
};

/** `tk-01` / `TK-010` / `mc-010` → `TK-001` / `TK-010` / `MC-010`. */
export function normalizeDbscardsOffListRef(
  raw: string | null | undefined,
): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  const match = /^([a-z]+)-0*(\d+)$/i.exec(trimmed);
  const family = match?.[1]!.toLowerCase();
  if (!match || !family || !Object.hasOwn(OFF_LIST_FAMILIES, family)) {
    return null;
  }
  const n = Number.parseInt(match[2]!, 10);
  if (!Number.isFinite(n) || n <= 0) return null;
  return formatDbsCollectorNumber(family, String(n).padStart(3, "0"));
}

function isPreferableTokenTitle(name: string): boolean {
  const lower = name.toLowerCase();
  return !(
    lower.includes("championship") ||
    lower.includes(" vol.") ||
    /\bv\d\b/i.test(name) ||
    lower.includes("(android")
  );
}

function scoreTokenEntry(entry: DbscardsIndexEntry): number {
  let score = 0;
  if (entry.imageFront) score += 4;
  if (isPreferableTokenTitle(entry.name)) score += 2;
  if (entry.slug && !/-(?:v\d|championship)/i.test(entry.slug)) score += 1;
  return score;
}

export function loadDbscardsIndex(lang: "fr" | "en"): DbscardsIndexEntry[] {
  const file = dbscardsIndexPath(DBS_CG_PACK_ID, lang);
  if (!existsSync(file)) return [];
  try {
    const raw = readJsonFile(file);
    return Array.isArray(raw) ? (raw as DbscardsIndexEntry[]) : [];
  } catch {
    return [];
  }
}

type TokenBucket = {
  printed: string;
  printKey: string;
  fr?: DbscardsIndexEntry;
  en?: DbscardsIndexEntry;
};

function pickBetter(
  prev: DbscardsIndexEntry | undefined,
  next: DbscardsIndexEntry,
): DbscardsIndexEntry {
  if (!prev) return next;
  return scoreTokenEntry(next) > scoreTokenEntry(prev) ? next : prev;
}

/**
 * Une fiche Bandai-shaped par numéro, titres FR+EN, faces dbscards.
 */
export function tokenCardsFromDbscardsEntries(
  fr: readonly DbscardsIndexEntry[],
  en: readonly DbscardsIndexEntry[],
): DbsParsedCard[] {
  const buckets = new Map<string, TokenBucket>();

  const ingest = (entry: DbscardsIndexEntry, lang: "fr" | "en") => {
    const printed = normalizeDbscardsOffListRef(entry.ref);
    if (!printed) return;
    const printKey = dbsPrintKey(printed);
    if (!printKey) return;
    const prev = buckets.get(printKey) ?? { printed, printKey };
    if (lang === "fr") prev.fr = pickBetter(prev.fr, entry);
    else prev.en = pickBetter(prev.en, entry);
    buckets.set(printKey, prev);
  };

  for (const entry of fr) ingest(entry, "fr");
  for (const entry of en) ingest(entry, "en");

  const out: DbsParsedCard[] = [];
  for (const bucket of [...buckets.values()].sort((a, b) =>
    a.printed.localeCompare(b.printed, "en"),
  )) {
    const parsed = parseDbsCollectorNumber(bucket.printed);
    const family = parsed && OFF_LIST_FAMILIES[parsed.set];
    if (!family) continue;
    const fr = bucket.fr;
    const en = bucket.en;
    const source = fr ?? en ?? null;
    if (!source) continue;
    const sourceUrl = `${DBSCARDS_ORIGIN}/cards/${source.slug}`;

    if (fr) {
      out.push({
        cardNumber: bucket.printed,
        setCode: parsed.set,
        number: parsed.number,
        grouping: parsed.grouping,
        printKey: bucket.printKey,
        lang: "fr",
        name: fr.name,
        awakenedName: null,
        setName: family.fr.setName,
        rarity: family.rarity,
        cardType: family.fr.cardType,
        color: null,
        character: null,
        power: null,
        imageUrl: fr.imageFront,
        backImageUrl: fr.imageBack,
        sourceUrl,
      });
    }
    if (en) {
      out.push({
        cardNumber: bucket.printed,
        setCode: parsed.set,
        number: parsed.number,
        grouping: parsed.grouping,
        printKey: bucket.printKey,
        lang: "en",
        name: en.name,
        awakenedName: null,
        setName: family.en.setName,
        rarity: family.rarity,
        cardType: family.en.cardType,
        color: null,
        character: null,
        power: null,
        imageUrl: en.imageFront,
        backImageUrl: en.imageBack,
        sourceUrl: `${DBSCARDS_ORIGIN}/cards/${en.slug}`,
      });
    }
  }
  return out;
}

/** Charge les index locaux et renvoie les cartes à fusionner. */
export function loadDbscardsTokenCards(
  packId = DBS_CG_PACK_ID,
): DbsParsedCard[] {
  void packId;
  return tokenCardsFromDbscardsEntries(
    loadDbscardsIndex("fr"),
    loadDbscardsIndex("en"),
  );
}
