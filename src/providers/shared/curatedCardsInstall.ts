/**
 * Mirror `curated/cards/` → `data/<pack>/cards/`.
 *
 * The tree is the contract: pack verso at `back.*`; set verso at
 * `{lang}/{set}/back.{lang}.*` (lang-first) or legacy `{set}/back.*`.
 * Language-specific versos use the filename `back.{lang}.*` — the runtime
 * already resolves those via `backFilenameCandidates`. Markdown is not part
 * of the tree and is not copied.
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  unlinkSync,
} from "node:fs";
import path from "node:path";

import {
  writeBufferIfChanged,
  writeLosslessWebpFile,
} from "@/lib/media/losslessWebp";
import { isSafeSegment } from "@/providers/shared/cardCatalogue/faceFiles";
import { createLog } from "@/lib/log";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

/** Pack/set sleeve — `back.webp`, locale `back.fr.*`, tier `back.ur.*` (Kayou). */
const BACK_FILE = /^back(?:\.([a-z0-9][a-z0-9-]*))?\.(webp|png|jpe?g)$/i;
const BACK_SIBLING = /^(back(?:\.[a-z0-9][a-z0-9-]*)?)\.(webp|png|jpe?g)$/i;
const LANG_DIR = /^[a-z]{2}(?:[a-z]{2})?$/i;

export type CuratedBackInstall = {
  src: string;
  dest: string;
  installed: boolean;
};

export function curatedDestStale(srcPath: string, destPath: string): boolean {
  if (!existsSync(destPath)) return true;
  return statSync(srcPath).mtimeMs > statSync(destPath).mtimeMs;
}

export function curatedCardsDir(curatedRoot: string): string {
  return path.join(curatedRoot, "cards");
}

/** `back.png` → `back.webp`; `back.fr.png` / `back.ur.png` → qualified webp. */
export function destBackWebpName(filename: string): string | null {
  const m = BACK_FILE.exec(filename);
  if (!m) return null;
  const qualifier = m[1]?.toLowerCase();
  return qualifier ? `back.${qualifier}.webp` : "back.webp";
}

/**
 * Remap curated set backs onto lang-first data layout.
 *
 * `s6/back.fr.webp` → `fr/s6/back.fr.webp`. Pack-level (`back.fr.webp`) and
 * unqualified set sleeves (`s28/back.webp`) stay unchanged.
 */
export function langFirstSetBackDestRel(destRel: string): string {
  const m = /^([^/]+)\/back\.([a-z]{2}(?:[a-z]{2})?)\.(webp)$/i.exec(destRel);
  if (!m) return destRel;
  const set = m[1]!;
  const lang = m[2]!.toLowerCase();
  const file = `back.${lang}.webp`;
  return `${lang}/${set}/${file}`;
}

export function listCuratedBackSources(
  cardsDir: string,
): { src: string; destRel: string }[] {
  if (!existsSync(cardsDir)) return [];
  const out: { src: string; destRel: string }[] = [];

  const collect = (dir: string, destDirRel: string) => {
    for (const name of readdirSync(dir)) {
      if (!isSafeSegment(name)) continue;
      const destName = destBackWebpName(name);
      if (!destName) continue;
      const src = path.join(dir, name);
      if (!statSync(src).isFile()) continue;
      const destRel = destDirRel ? `${destDirRel}/${destName}` : destName;
      out.push({ src, destRel });
    }
  };

  collect(cardsDir, "");

  for (const name of readdirSync(cardsDir)) {
    if (!isSafeSegment(name)) continue;
    const abs = path.join(cardsDir, name);
    if (!statSync(abs).isDirectory()) continue;

    // Lang-first set sleeves: `cards/{lang}/{set}/back.{lang}.*`
    if (LANG_DIR.test(name)) {
      for (const set of readdirSync(abs)) {
        if (!isSafeSegment(set)) continue;
        const setDir = path.join(abs, set);
        if (!statSync(setDir).isDirectory()) continue;
        collect(setDir, `${name}/${set}`);
      }
      continue;
    }

    // Legacy set-first: `cards/{set}/back.*` (mapDestRel → lang-first data).
    collect(abs, name);
  }

  return out.sort((a, b) => a.destRel.localeCompare(b.destRel));
}

/** Faces live in `{set}/{lang}/`; a shared sleeve does not. */
function warnMisplacedLangBacksUnder(cardsDir: string): void {
  if (!existsSync(cardsDir)) return;
  for (const set of readdirSync(cardsDir)) {
    if (!isSafeSegment(set)) continue;
    // Lang-first trees (`cards/{lang}/{set}/`) are collected above — not
    // misplaced. Two-letter set codes (dn, nm, …) also match LANG_DIR.
    if (LANG_DIR.test(set)) continue;
    const setDir = path.join(cardsDir, set);
    if (!statSync(setDir).isDirectory()) continue;
    for (const name of readdirSync(setDir)) {
      if (!LANG_DIR.test(name)) continue;
      const langDir = path.join(setDir, name);
      if (!statSync(langDir).isDirectory()) continue;
      for (const file of readdirSync(langDir)) {
        if (!destBackWebpName(file)) continue;
        rawLog.warn(
          `   curated back ignored at cards/${set}/${name}/${file} — ` +
            `place a shared sleeve at cards/${set}/back.png ` +
            `(or cards/${set}/back.${name}.png for that locale only)`,
        );
      }
    }
  }
}

function unlinkLegacySiblings(destPath: string): void {
  const dir = path.dirname(destPath);
  const destName = path.basename(destPath);
  const stem = destName.replace(/\.webp$/i, "");
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    if (name === destName) continue;
    const m = BACK_SIBLING.exec(name);
    if (!m || m[1]!.toLowerCase() !== stem.toLowerCase()) continue;
    unlinkSync(path.join(dir, name));
  }
}

async function writeBackWebp(src: string, dest: string): Promise<void> {
  mkdirSync(path.dirname(dest), { recursive: true });
  if (/\.webp$/i.test(src)) {
    writeBufferIfChanged(dest, readFileSync(src));
    return;
  }
  await writeLosslessWebpFile(src, dest);
}

/**
 * Install every pack/set `back.*` under `curated/cards/` as lossless `back.webp`
 * at the same relative directory in `data/<pack>/cards/`.
 */
export async function installCuratedCardBacks(opts: {
  curatedCardsDir: string;
  destCardsDir: string;
  force?: boolean;
  dryRun?: boolean;
  /** Rewrite a pack-level `back.webp` (Naruto EN sleeve → `back.en.webp`). */
  packBackDestName?: string;
  /** Only install these set folders (and pack-level backs). */
  includeSetCodes?: readonly string[];
  /** Remap relative dest (e.g. lang-first set backs). */
  mapDestRel?: (destRel: string) => string;
}): Promise<CuratedBackInstall[]> {
  warnMisplacedLangBacksUnder(opts.curatedCardsDir);
  const allow = opts.includeSetCodes?.length
    ? new Set(opts.includeSetCodes.map((s) => s.trim().toLowerCase()))
    : null;
  const rows: CuratedBackInstall[] = [];
  for (const { src, destRel: rawDestRel } of listCuratedBackSources(
    opts.curatedCardsDir,
  )) {
    if (allow) {
      const setSeg = rawDestRel.includes("/")
        ? rawDestRel.slice(0, rawDestRel.indexOf("/")).toLowerCase()
        : null;
      // Pack-level back.webp always kept; set backs filtered.
      if (setSeg && !allow.has(setSeg)) continue;
    }
    let destRel =
      opts.packBackDestName && rawDestRel === "back.webp"
        ? opts.packBackDestName
        : rawDestRel;
    if (opts.mapDestRel) destRel = opts.mapDestRel(destRel);
    const dest = path.join(opts.destCardsDir, destRel);
    const stale = opts.force || curatedDestStale(src, dest);
    if (!stale) {
      rows.push({ src, dest, installed: false });
      continue;
    }
    if (opts.dryRun) {
      rows.push({ src, dest, installed: true });
      continue;
    }
    await writeBackWebp(src, dest);
    unlinkLegacySiblings(dest);
    rows.push({ src, dest, installed: true });
  }
  return rows;
}
