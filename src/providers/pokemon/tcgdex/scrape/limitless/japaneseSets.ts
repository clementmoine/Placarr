/**
 * Séries japonaises listées par Limitless, de Noir & Blanc à aujourd'hui : code
 * imprimé, date, puis numéro et nom japonais de chaque carte. TCGdex annonce
 * une partie de ces séries sans leurs cartes et ignore les decks.
 *
 * Une page par série, relue tant que la série est récente. Relevé dans
 * `data/pokemon/sources/limitless-ja-sets.json`.
 */
import { load } from "cheerio";

import { sleep } from "@/lib/async";
import { readJsonFileIfExists, writeJsonFile } from "@/lib/fs/jsonFile";
import { fetchHtmlPage } from "@/lib/http/htmlPage";
import { pokemonSyncedSourcePath } from "@/providers/pokemon/syncedSources";

import { LIMITLESS_ENERGY_LETTER } from "./fillJaFaces";

export const LIMITLESS_JA_SOURCE_ID = "limitless";
const ORIGIN = "https://limitlesstcg.com";
const LEDGER_FILE = "limitless-ja-sets.json";
const DELAY_MS = 1_000;
const DAY_MS = 86_400_000;
/** Une liste bouge encore quelques mois après la sortie. */
const SETTLED_AFTER_MS = 120 * DAY_MS;
const RECHECK_AFTER_MS = 6 * DAY_MS;

export type LimitlessJaSet = {
  /** Code imprimé (`BW1w`), qui nomme aussi les images. */
  code: string;
  name: string;
  /** Nom anglais donné par le site. */
  nameEn: string;
  releasedAt: string | null;
  observedAt: string;
  cards: { number: string; title: string }[];
};

type Ledger = { version: 1; sets: LimitlessJaSet[] };

export function limitlessJaSetUrl(code: string): string {
  return `${ORIGIN}/cards/jp/${encodeURIComponent(code)}`;
}

/** `17 Dec 10` → `2010-12-17`. */
function isoDate(text: string): string | null {
  const [, day, month, year] = /^(\d{1,2}) ([A-Z][a-z]{2}) (\d{2})$/.exec(
    text.trim(),
  ) ?? [null, null, null, null];
  if (!day || !month || !year) return null;
  const time = Date.parse(`${day} ${month} 20${year} UTC`);
  return Number.isFinite(time)
    ? new Date(time).toISOString().slice(0, 10)
    : null;
}

export function parseLimitlessJaIndex(
  html: string,
): Pick<LimitlessJaSet, "code" | "nameEn" | "releasedAt">[] {
  const $ = load(html);
  return $("tr")
    .toArray()
    .flatMap((row) => {
      const links = $(row).find('a[href^="/cards/jp/"]');
      const code = $(row).find(".code").text().trim();
      if (!code || links.length < 2) return [];
      const label = links.first().clone();
      label.find(".code").remove();
      return [
        {
          code,
          nameEn: label.text().trim(),
          releasedAt: isoDate(links.eq(1).text()),
        },
      ];
    });
}

/** `拡張パック「ホワイトコレクション」` → `ホワイトコレクション`, comme TCGdex. */
function setName(label: string): string {
  return /パック「([^」]+)」$/.exec(label)?.[1] ?? label;
}

export function parseLimitlessJaSet(
  html: string,
): Pick<LimitlessJaSet, "name" | "cards"> | null {
  const $ = load(html);
  let name = "";
  const cards = $("tr[data-hover]")
    .toArray()
    .flatMap((row) => {
      const links = $(row).find('a[href^="/cards/jp/"]');
      const number = links.eq(0).text().trim();
      const title = links.eq(1).text().trim();
      name ||= $(row).find("[data-tooltip]").first().attr("data-tooltip") ?? "";
      return number && title ? [{ number, title }] : [];
    });
  return cards.length > 0 && name
    ? { name: setName(name.trim()), cards }
    : null;
}

const ENERGY_LOCAL_ID: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(LIMITLESS_ENERGY_LETTER).map(([id, letter]) => [
    letter,
    id.toUpperCase(),
  ]),
);

/** Numéro tel que le catalogue le range : `1` → `001`, `R` → `FIR`. */
export function limitlessJaLocalId(number: string): string {
  const raw = number.trim().toUpperCase();
  return /^\d+/.test(raw)
    ? raw.replace(/^\d+/, (digits) => digits.padStart(3, "0"))
    : (ENERGY_LOCAL_ID[raw] ?? raw);
}

function ledgerPath(): string {
  return pokemonSyncedSourcePath(LEDGER_FILE);
}

export function readLimitlessJaSets(): LimitlessJaSet[] {
  return readJsonFileIfExists<Ledger>(ledgerPath())?.sets ?? [];
}

/**
 * Relit la liste, puis les séries nouvelles ou récentes. Une page en échec
 * garde sa version précédente ; trois échecs de suite arrêtent la passe.
 */
export async function refreshLimitlessJaSets(
  opts: {
    signal?: AbortSignal;
    onProgress?: (message: string) => void;
    now?: Date;
    delayMs?: number;
    fetchHtml?: (url: string) => Promise<string | null>;
  } = {},
): Promise<LimitlessJaSet[]> {
  const now = opts.now ?? new Date();
  const fetchHtml =
    opts.fetchHtml ??
    ((url: string) => fetchHtmlPage(url, { signal: opts.signal }));
  const kept = new Map(readLimitlessJaSets().map((set) => [set.code, set]));
  const save = () =>
    writeJsonFile(ledgerPath(), {
      version: 1,
      sets: [...kept.values()],
    } satisfies Ledger);

  const index = parseLimitlessJaIndex(
    (await fetchHtml(`${ORIGIN}/cards/jp`)) ?? "",
  );
  let fetched = 0;
  let failures = 0;
  for (const head of index) {
    const old = kept.get(head.code);
    const settled =
      now.getTime() - Date.parse(head.releasedAt ?? "") > SETTLED_AFTER_MS;
    const recent =
      old && now.getTime() - Date.parse(old.observedAt) < RECHECK_AFTER_MS;
    if (old && (settled || recent)) continue;
    if (fetched + failures > 0) {
      await sleep(opts.delayMs ?? DELAY_MS, opts.signal);
    }
    opts.signal?.throwIfAborted();
    const page = parseLimitlessJaSet(
      (await fetchHtml(
        `${limitlessJaSetUrl(head.code)}?display=list&show=all`,
      )) ?? "",
    );
    if (!page) {
      failures += 1;
      if (failures >= 3 && fetched === 0) break;
      continue;
    }
    kept.set(head.code, { ...head, ...page, observedAt: now.toISOString() });
    fetched += 1;
    // Une Sync interrompue reprend où elle en était.
    if (fetched % 20 === 0) {
      save();
      opts.onProgress?.(`Limitless : ${fetched} séries japonaises lues`);
    }
  }
  if (fetched > 0) save();
  opts.onProgress?.(
    `Limitless : ${kept.size} séries japonaises, ${fetched} lues, ${failures} sans cartes`,
  );
  return [...kept.values()];
}
