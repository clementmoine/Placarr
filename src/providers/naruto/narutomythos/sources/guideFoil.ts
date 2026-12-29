/**
 * Où brillent les communes et peu communes : le guide officiel montre la même
 * illustration entière sans foil et en holo. Ce qui change entre les deux est
 * la zone brillante (`shared/cardFoilMask/foilPair`).
 *
 * https://www.narutotcgmythos.com/collection-guide (consulté le 2026-12-28)
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import sharp from "sharp";

import { fetchHtmlPage } from "@/lib/http/htmlPage";
import { foilPackDir } from "@/lib/packPaths";
import { downloadCardFaceBytes } from "@/providers/shared/cardCatalogue/faceInstall";
import { foilPairMask } from "@/providers/shared/cardFoilMask/foilPair";

import { mythosGuideMaskFile } from "../finishes";
import { NARUTO_MYTHOS_PACK_ID } from "../pack";
import type { MythosOfficialPrint } from "../parse/catalogues";

const GUIDE_URL = "https://www.narutotcgmythos.com/collection-guide";
/** Format des cartes, au même rapport que nos faces. */
const SETTINGS = { width: 745, height: 1040, blur: 5, minShift: 4 } as const;

export type MythosGuidePair = {
  number: string;
  rarity: string;
  /** Premier mot du nom : distingue le même numéro d'une autre série. */
  name: string;
  faceUrl: string;
  holoUrl: string;
};

/** `09_C_Naruto_Genin_HOLO.png` et l'image du même nom sans suffixe. */
export function parseMythosGuidePairs(html: string): MythosGuidePair[] {
  const pairs = new Map<string, MythosGuidePair>();
  const urls = new Set(html.match(/https:\/\/[^\s"'()<>]+\.(?:png|webp)/g));
  for (const holoUrl of urls) {
    const base = /^(.*\/(\d+)_([A-Z]+)_([^/_]+)[^/]*)_HOLO\.\w+$/.exec(holoUrl);
    if (!base) continue;
    const faceUrl = [`${base[1]}.webp`, `${base[1]}.png`].find((url) =>
      urls.has(url),
    );
    if (!faceUrl) continue;
    pairs.set(holoUrl, {
      number: base[2]!.padStart(4, "0"),
      rarity: base[3]!,
      name: base[4]!,
      faceUrl,
      holoUrl,
    });
  }
  return [...pairs.values()];
}

/** La carte seule : le guide l'entoure d'une marge transparente. */
async function cardPixels(file: Buffer): Promise<Buffer> {
  const { info } = await sharp(
    await sharp(file).ensureAlpha().extractChannel("alpha").png().toBuffer(),
  )
    .trim({ background: "#000", threshold: 128 })
    .toBuffer({ resolveWithObject: true });
  return sharp(file)
    .extract({
      left: -(info.trimOffsetLeft ?? 0),
      top: -(info.trimOffsetTop ?? 0),
      width: info.width,
      height: info.height,
    })
    .flatten({ background: "#fff" })
    .toColourspace("srgb")
    .resize(SETTINGS.width, SETTINGS.height, { fit: "fill" })
    .raw()
    .toBuffer();
}

/** Masque WebP : blanc là où la version holo s'écarte de l'autre. */
export async function measureFoilZone(
  face: Buffer,
  holo: Buffer,
): Promise<Buffer> {
  const pair = [await cardPixels(face), await cardPixels(holo)] as const;
  return (await foilPairMask(...pair, SETTINGS)).mask;
}

/** Les images du guide portent « 1st edition ». */
function guidePrint(
  pair: MythosGuidePair,
  prints: readonly MythosOfficialPrint[],
): MythosOfficialPrint | null {
  const found = prints.filter(
    (print) =>
      print.number === pair.number &&
      print.rarity === pair.rarity &&
      !print.grouping &&
      print.edition === "1st edition" &&
      print.titles.some(
        ({ lang, fullName }) =>
          lang === "en" && fullName.split(/\s/)[0] === pair.name,
      ),
  );
  return found.length === 1 ? found[0]! : null;
}

export async function syncMythosGuideMasks(opts: {
  prints: readonly MythosOfficialPrint[];
  force?: boolean;
  page?: () => Promise<string | null>;
  download?: (url: string) => Promise<Buffer | null>;
}): Promise<{ pairs: number; written: number; kept: number; failed: number }> {
  const page = opts.page ?? (() => fetchHtmlPage(GUIDE_URL));
  const download =
    opts.download ??
    ((url: string) =>
      downloadCardFaceBytes(url, { referer: GUIDE_URL, requireImage: true }));
  const pairs = parseMythosGuidePairs((await page()) ?? "");
  const result = { pairs: pairs.length, written: 0, kept: 0, failed: 0 };
  const dir = foilPackDir(NARUTO_MYTHOS_PACK_ID);
  for (const pair of pairs) {
    const print = guidePrint(pair, opts.prints);
    if (!print) {
      result.failed += 1;
      continue;
    }
    const dest = path.join(
      dir,
      mythosGuideMaskFile(print.setCode, print.number, print.grouping),
    );
    if (!opts.force && existsSync(dest)) {
      result.kept += 1;
      continue;
    }
    const face = await download(pair.faceUrl);
    const holo = face && (await download(pair.holoUrl));
    if (!holo) {
      result.failed += 1;
      continue;
    }
    mkdirSync(dir, { recursive: true });
    writeFileSync(dest, await measureFoilZone(face, holo));
    result.written += 1;
  }
  return result;
}
