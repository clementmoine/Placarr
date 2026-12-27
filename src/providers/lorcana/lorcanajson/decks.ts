/**
 * Decks officiels Lorcana (démarrage, Gateway, Quête) avec leurs quantités,
 * publiés par LorcanaJSON dans une archive par langue. Relevé écrit par la
 * Sync dans `data/lorcana/sources/lorcanajson-decks.json`, lu par les liens
 * entre cartes (ADR-060).
 */
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import {
  readJsonFile,
  readJsonFileIfExists,
  writeJsonFile,
} from "@/lib/fs/jsonFile";
import { httpGet } from "@/lib/http/httpClient";
import { packSyncedSourcePath } from "@/lib/packPaths";
import { extractZipToDir } from "@/providers/shared/zipArchive";
import { trimmedStringOrNumber } from "@/lib/shared/coerce";

import { LORCANA_LANGUAGES } from "./fetch";

const DECKS_URL = "https://lorcanajson.org/files/current";
const DECK_FILE = /^deckdata\.([\w-]+)\.json$/;

type RawDeck = {
  name?: unknown;
  type?: unknown;
  cards?: { id?: unknown; amount?: unknown }[];
};

export type LorcanaDeck = {
  /** `S1-1` : code de l'archive, le même dans toutes les langues. */
  code: string;
  url: string;
  name: Record<string, string>;
  type: Record<string, string>;
  /** Identifiant LorcanaJSON de chaque carte, et son nombre d'exemplaires. */
  cards: { id: string; amount: number }[];
};
export type LorcanaDeckLedger = { observed: string; decks: LorcanaDeck[] };

const ledgerPath = () =>
  packSyncedSourcePath("lorcana", "lorcanajson-decks.json");

export function readLorcanaDeckLedger(): LorcanaDeckLedger | null {
  return readJsonFileIfExists<LorcanaDeckLedger>(ledgerPath());
}

/** Réunit les fichiers d'un même deck ; l'anglais fait foi pour la liste. */
export function mergeLorcanaDecks(
  byLanguage: Readonly<Record<string, Readonly<Record<string, RawDeck>>>>,
): LorcanaDeck[] {
  return Object.entries(byLanguage.en ?? {}).flatMap(([code, raw]) => {
    const cards = (raw.cards ?? []).flatMap((card) => {
      const id = trimmedStringOrNumber(card.id);
      const amount = Number(card.amount);
      return id && amount > 0 ? [{ id, amount }] : [];
    });
    if (!trimmedStringOrNumber(raw.name) || !cards.length) return [];
    const texts = (field: "name" | "type") =>
      Object.fromEntries(
        Object.entries(byLanguage).flatMap(([lang, decks]) => {
          const text = trimmedStringOrNumber(decks[code]?.[field]);
          return text ? [[lang, text]] : [];
        }),
      );
    return [
      {
        code,
        url: `${DECKS_URL}/en/decks/deckdata.${code}.json`,
        name: texts("name"),
        type: texts("type"),
        cards,
      },
    ];
  });
}

async function fetchDecks(
  language: string,
  signal?: AbortSignal,
): Promise<Record<string, RawDeck>> {
  const response = await httpGet<ArrayBuffer>(
    `${DECKS_URL}/${language}/decks/allDecks.zip`,
    { responseType: "arraybuffer", signal },
  );
  const dir = await mkdtemp(path.join(os.tmpdir(), "lorcana-decks-"));
  try {
    const zip = path.join(dir, "decks.zip");
    const out = path.join(dir, "out");
    await writeFile(zip, Buffer.from(response.data));
    await extractZipToDir(zip, out, "lorcana decks");
    const decks: Record<string, RawDeck> = {};
    for (const file of await readdir(out)) {
      const code = DECK_FILE.exec(file)?.[1];
      if (code) decks[code] = readJsonFile<RawDeck>(path.join(out, file));
    }
    return decks;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Rend le nombre de decks relevés. Une réponse vide n'efface pas le relevé. */
export async function syncLorcanaDecks(signal?: AbortSignal): Promise<number> {
  const byLanguage: Record<string, Record<string, RawDeck>> = {};
  for (const language of LORCANA_LANGUAGES) {
    byLanguage[language] = await fetchDecks(language, signal);
  }
  const decks = mergeLorcanaDecks(byLanguage);
  if (!decks.length) throw new Error("archive des decks LorcanaJSON vide");
  writeJsonFile(ledgerPath(), {
    observed: new Date().toISOString(),
    decks,
  } satisfies LorcanaDeckLedger);
  return decks.length;
}
