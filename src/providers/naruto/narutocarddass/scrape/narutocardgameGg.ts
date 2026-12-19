import { mkdirSync, existsSync } from "node:fs";
import path from "node:path";
import { sleep } from "@/lib/async";
import { writeJsonFile, readJsonFile } from "@/lib/fs/jsonFile";
import { httpGet } from "@/lib/http/httpClient";
import { SAFARI_USER_AGENT } from "@/lib/http/userAgents";
import { dataRoot } from "@/lib/runtimeData";
import {
  type GgCard,
  ggArchiveIndexUrl,
  parseGgCardIndex,
  ggClassicImageUrl,
  ggCardName,
} from "@/providers/naruto/shared/gg/parseNarutoCardGameGg";
import {
  existingNarutoArtForSource,
  extFromMagic,
  saveNarutoFace,
} from "../disk";
import {
  resolveNarutoLedgerPrintKeys,
  narutoFamilyForPrefix,
} from "../identity";
import { NarutoPrintRow, NarutoTitleRow } from "../indexStore";
import { NARUTO_PACK_ID } from "../packs";
import { rawLog } from "./common";

// ─── scrapeNarutoCardGameGg ──────────────────────────────────────────────────────────
/**
 * Moisson de narutocardgame.gg → faces du CCG anglais.
 *
 * Une requête pour l'index — il tient les 4 452 cartes, set compris dans
 * l'URL — puis une par visuel. Les faces sont servies en **350×490**, bien
 * plus petites que ce que nous tenons déjà (jusqu'à 1414×2000) : elles ne
 * remplacent rien, mais elles couvrent ce qu'on n'a pas du tout, et le
 * classement par pixels les reléguera partout ailleurs.
 *
 * Les noms (slug URL → Title Case) ne sont fusionnés que pour combler un
 * trou EN : Goat / Bandai / etc. gardent la priorité.
 */
const cardGameGg_LANG = "en";

export const GG_STAGING = "narutocardgame-gg";

export function ggStagingDir(root?: string): string {
  return path.join(
    root ?? path.join(dataRoot(), NARUTO_PACK_ID),
    "staging",
    GG_STAGING,
  );
}

export async function fetchGgCardIndex(): Promise<GgCard[]> {
  const response = await httpGet(ggArchiveIndexUrl("classic-ccg"), {
    headers: { "User-Agent": SAFARI_USER_AGENT },
    timeout: 60000,
  });
  const html = String((response as { data?: unknown }).data ?? "");
  return parseGgCardIndex(html, "classic-ccg");
}
/** `n` + 1 → `n0001`, la forme que le catalogue emploie. */

export function ggDiskNumber(card: GgCard): string {
  return `${card.prefix}${String(card.number).padStart(4, "0")}`;
}

export function writeGgIndex(cards: readonly GgCard[], root?: string): string {
  const dir = ggStagingDir(root);
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "cards.json");
  writeJsonFile(file, {
    source: ggArchiveIndexUrl("classic-ccg"),
    observed: new Date().toISOString().slice(0, 10),
    cards: cards.length,
    rows: cards.map((card) => ({ ...card, number: ggDiskNumber(card) })),
  });
  return file;
}
/**
 * Rapatrie les visuels, un par carte.
 *
 * Quatre mille requêtes sur un seul hôte : la cadence reste basse, et une
 * carte déjà servie n'est pas redemandée. Les octets d'origine sont écrits tels
 * quels — le format est du JPEG et le réencoder ne ferait que perdre.
 */

export async function downloadGgFaces(input: {
  cards: readonly GgCard[];
  cardsDir: string;
  /** `n` → `ninja` : le dossier disque de la famille. */
  folderOf: (prefix: string) => string | null;
  force?: boolean;
  delayMs?: number;
  onProgress?: (done: number, total: number) => void;
}): Promise<{ written: number; skipped: number; failed: string[] }> {
  const delay = input.delayMs ?? 350;
  let written = 0;
  let skipped = 0;
  const failed: string[] = [];

  for (const [index, card] of input.cards.entries()) {
    const folder = input.folderOf(card.prefix);
    if (!folder) {
      failed.push(`${card.prefix}${card.number} (famille inconnue)`);
      continue;
    }
    const id = ggDiskNumber(card);
    const dir = path.join(input.cardsDir, folder, id, cardGameGg_LANG);
    if (!input.force && existingNarutoArtForSource(dir, "narutocardgamegg")) {
      skipped += 1;
      continue;
    }
    try {
      const response = await httpGet(ggClassicImageUrl(card), {
        headers: { "User-Agent": SAFARI_USER_AGENT },
        responseType: "arraybuffer",
        timeout: 30000,
      });
      const data = (response as { data?: ArrayBuffer }).data;
      if (!data) throw new Error("vide");
      const buf = Buffer.from(data);
      if (extFromMagic(buf) === ".bin") throw new Error("bin");
      const saved = await saveNarutoFace({
        cardDir: dir,
        buf,
        source: "narutocardgamegg",
        lang: cardGameGg_LANG,
        force: input.force,
      });
      if (saved === "skip") skipped += 1;
      else written += 1;
    } catch {
      failed.push(id);
    }
    if ((index + 1) % 200 === 0) {
      input.onProgress?.(index + 1, input.cards.length);
    }
    await sleep(delay);
  }
  return { written, skipped, failed };
}

export type GgClassicTitleRow = Omit<GgCard, "number"> & {
  /** Disk id already padded (`nc0001`) when loaded from staging. */
  number: string;
};

export function loadGgClassicTitleLedger(
  packDir?: string,
): GgClassicTitleRow[] {
  const file = path.join(
    packDir ?? path.join(dataRoot(), NARUTO_PACK_ID),
    "staging",
    GG_STAGING,
    "cards.json",
  );
  if (!existsSync(file)) return [];
  try {
    const raw = readJsonFile<{
      rows?: Array<Partial<GgClassicTitleRow>>;
    }>(file);
    const rows = Array.isArray(raw.rows) ? raw.rows : [];
    return rows.filter((row): row is GgClassicTitleRow => {
      return (
        typeof row?.prefix === "string" &&
        typeof row?.slug === "string" &&
        typeof row?.number === "string" &&
        row.slug.trim().length > 0 &&
        row.number.trim().length > 0
      );
    });
  } catch {
    return [];
  }
}
/**
 * Fill EN titles from narutocardgame.gg slugs when the print already exists
 * and has no EN name. Never mints prints; never overwrites attested names.
 */

export function mergeGgClassicTitlesIntoIndex(input: {
  prints: NarutoPrintRow[];
  titles: NarutoTitleRow[];
  packDir?: string;
  cards?: readonly GgClassicTitleRow[];
}): {
  prints: NarutoPrintRow[];
  titles: NarutoTitleRow[];
  titled: string[];
} {
  const cards = input.cards ?? loadGgClassicTitleLedger(input.packDir);
  const prints = [...input.prints];
  const titles = [...input.titles];
  const printKeys = new Set(prints.map((p) => p.printKey));
  const titledEn = new Set(
    titles
      .filter((t) => t.lang.toLowerCase() === "en" && t.fullName.trim())
      .map((t) => t.printKey),
  );
  const titled: string[] = [];
  for (const row of cards) {
    const keys = resolveNarutoLedgerPrintKeys(row.number, null, prints).filter(
      (printKey) => printKeys.has(printKey),
    );
    const name = ggCardName(row.slug).trim();
    if (!name || !keys.length) continue;
    for (const printKey of keys) {
      if (titledEn.has(printKey)) continue;
      titles.push({
        printKey,
        lang: "en",
        fullName: name,
        nameSource: "narutocardgamegg",
      });
      titledEn.add(printKey);
      titled.push(printKey);
    }
  }
  titled.sort((a, b) => a.localeCompare(b));
  return { prints, titles, titled };
}

export type ScrapeNarutoCardGameGgOptions = {
  force?: boolean;
  delayMs?: number;
  limit?: number;
  packRoot?: string;
};
/** Index + download → `art.narutocardgamegg.*` under EN card folders. */

export async function scrapeNarutoCardGameGgCards(
  options: ScrapeNarutoCardGameGgOptions = {},
): Promise<{ written: number; skipped: number; failed: string[] }> {
  const packRoot = options.packRoot ?? path.join(dataRoot(), NARUTO_PACK_ID);
  const cards = await fetchGgCardIndex();
  writeGgIndex(cards, packRoot);
  const slice =
    typeof options.limit === "number" && options.limit > 0
      ? cards.slice(0, options.limit)
      : cards;
  rawLog.info(
    `── narutocardgame.gg : ${slice.length}/${cards.length} faces EN → art.narutocardgamegg.*`,
  );
  const result = await downloadGgFaces({
    cards: slice,
    cardsDir: path.join(packRoot, "cards"),
    folderOf: (prefix) => narutoFamilyForPrefix(prefix),
    force: options.force,
    delayMs: options.delayMs,
    onProgress: (done, total) => {
      if (done % 200 === 0 || done === total) {
        rawLog.info(`── narutocardgame.gg : ${done}/${total}`);
      }
    },
  });
  rawLog.info(
    JSON.stringify({
      narutocardgamegg: true,
      written: result.written,
      skipped: result.skipped,
      failed: result.failed.length,
    }),
  );
  return result;
}
