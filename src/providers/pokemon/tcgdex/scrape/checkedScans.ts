/**
 * Images relevées carte par carte (`curated/sources/checked-scans.json`) →
 * `art.<source>.<ext>`, pour les tirages qu'aucune autre étape ne comble.
 *
 * Chaque entrée a été ouverte et regardée : bonne carte, bon numéro, bonne
 * langue. Une source sans accord du propriétaire (`approved: null`) reste
 * écrite dans la liste, mais la Sync ne lui demande rien.
 */
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { sleep } from "@/lib/async";
import { readJsonFile } from "@/lib/fs/jsonFile";

import {
  pokemonFaceFilename,
  refreshPokemonFaceDecision,
  type PokemonFaceSource,
} from "../disk/faceChoice";
import { pokemonPaperCardDir } from "../disk/paperCardDisk";
import {
  listPokemonFaceGapTargets,
  type PokemonFaceGapTarget,
} from "./faceGaps";
import { downloadScan } from "./pokecardex/downloadScan";
import { downloadPokemonFace } from "./faces";

type CheckedScan = {
  source: PokemonFaceSource;
  lang: string;
  setId: string;
  /** Adresse de l'image et de la page à citer, avec `{n}`, `{file}`, `{wiki}`. */
  image: string;
  page: string;
  file?: string;
  checked: string;
  /** Numéros du catalogue ; en objet, numéro → valeur de `{n}` chez la source. */
  cards: "all" | readonly string[] | Readonly<Record<string, string>>;
};

export type CheckedScanLedger = {
  sources: Readonly<Record<string, { site: string; approved: string | null }>>;
  scans: readonly CheckedScan[];
};

export function readCheckedScans(): CheckedScanLedger {
  return readJsonFile<CheckedScanLedger>(
    path.join(
      process.cwd(),
      "src/providers/pokemon/tcgdex/curated/sources/checked-scans.json",
    ),
  );
}

/** Encode comme MediaWiki : apostrophe et parenthèses comprises. */
function wikiEncode(file: string): string {
  return encodeURIComponent(file).replace(
    /['()]/g,
    (char) => `%${char.charCodeAt(0).toString(16)}`,
  );
}

/** Dossier d'un fichier MediaWiki : les premiers chiffres du MD5 de son nom. */
function wikiPath(file: string): string {
  const hash = createHash("md5").update(file).digest("hex");
  return `${hash[0]}/${hash.slice(0, 2)}/${wikiEncode(file)}`;
}

function sourceNumber(scan: CheckedScan, localId: string): string | null {
  const { cards } = scan;
  if (cards === "all") return localId;
  const wanted = localId.toLowerCase();
  if (Array.isArray(cards)) {
    return cards.find((id) => id.toLowerCase() === wanted) ?? null;
  }
  const hit = Object.entries(cards).find(([id]) => id.toLowerCase() === wanted);
  return hit?.[1] ?? null;
}

export function checkedScanFor(
  print: Pick<PokemonFaceGapTarget, "setId" | "localId" | "lang">,
  ledger: CheckedScanLedger,
): { source: PokemonFaceSource; image: string; page: string } | null {
  for (const scan of ledger.scans) {
    if (scan.lang !== print.lang || scan.setId !== print.setId.toLowerCase()) {
      continue;
    }
    const number = sourceNumber(scan, print.localId);
    if (!number) continue;
    const fillNumber = (text: string) =>
      text
        .replaceAll("{n3}", number.padStart(3, "0"))
        .replaceAll("{n}", number);
    const file = fillNumber(scan.file ?? "");
    const fill = (text: string) =>
      fillNumber(text)
        .replaceAll("{wiki}", wikiPath(file))
        .replaceAll("{file}", wikiEncode(file));
    return {
      source: scan.source,
      image: fill(scan.image),
      page: fill(scan.page),
    };
  }
  return null;
}

export type CheckedScansReport = {
  written: number;
  failed: number;
  /** Images connues d'une source pas encore autorisée. */
  waiting: number;
  waitingSources: string[];
};

export async function fillCheckedScans(
  opts: {
    cardsRoot?: string;
    /** Pause entre deux images : une seule demande à la fois. */
    delayMs?: number;
    onProgress?: (message: string) => void;
    /** Test seams. */
    ledger?: CheckedScanLedger;
    prints?: readonly PokemonFaceGapTarget[];
    downloadImage?: (url: string) => Promise<Buffer | null>;
  } = {},
): Promise<CheckedScansReport> {
  const ledger = opts.ledger ?? readCheckedScans();
  const prints =
    opts.prints ??
    listPokemonFaceGapTargets({
      languages: [...new Set(ledger.scans.map((scan) => scan.lang))],
      setIds: [...new Set(ledger.scans.map((scan) => scan.setId))],
      withoutCatalogueArt: true,
    });
  const report: CheckedScansReport = {
    written: 0,
    failed: 0,
    waiting: 0,
    waitingSources: [],
  };
  for (const print of prints) {
    const scan = checkedScanFor(print, ledger);
    if (!scan) continue;
    if (!ledger.sources[scan.source]?.approved) {
      report.waiting += 1;
      if (!report.waitingSources.includes(scan.source)) {
        report.waitingSources.push(scan.source);
      }
      continue;
    }
    // PokéCardex ne sert ses scans qu'avec sa propre page en référence.
    const download =
      opts.downloadImage ??
      (scan.source === "pokecardex" ? downloadScan : downloadPokemonFace);
    const buf = await download(scan.image);
    await sleep(opts.delayMs ?? 700);
    if (!buf) {
      report.failed += 1;
      opts.onProgress?.(`absente : ${print.printKey} (${scan.page})`);
      continue;
    }
    const cardDir = pokemonPaperCardDir({
      ...print,
      cardsRoot: opts.cardsRoot,
    });
    const ext =
      /\.(png|webp)$/.exec(new URL(scan.image).pathname)?.[1] ?? "jpg";
    mkdirSync(cardDir, { recursive: true });
    writeFileSync(
      path.join(cardDir, pokemonFaceFilename(scan.source, "art", ext)),
      buf,
    );
    refreshPokemonFaceDecision(cardDir, print.lang);
    report.written += 1;
  }
  return report;
}
