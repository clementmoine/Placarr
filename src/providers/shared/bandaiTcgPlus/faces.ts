/**
 * Comble les trous d'un pack avec les images de BANDAI TCG+.
 *
 * Elles portent SAMPLE : elles ne servent qu'aux tirages dont aucune face
 * propre n'est connue. La source ne nomme pas les versions, donc chaque image
 * est comparée à la face officielle du tirage exact avant d'être rangée. Sans
 * preuve, rien n'est écrit.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { sleep } from "@/lib/async";
import { createTtlCache } from "@/lib/cache";
import { readJsonFileIfExists, writeJsonFile } from "@/lib/fs/jsonFile";
import { throwIfJobAborted } from "@/lib/http/jobAbort";
import { createLog } from "@/lib/log";
import { toLosslessWebp } from "@/lib/media/losslessWebp";
import { packLogsDir } from "@/lib/packPaths";

import {
  cardArtLikeness,
  SAME_PRINT_FROM,
  trimTransparentMargin,
} from "../cardCatalogue/cardArtLikeness";
import { downloadCardFaceBytes } from "../cardCatalogue/faceInstall";

import type { BandaiTcgPlusCard } from "./list";
import { BANDAI_TCG_PLUS_SOURCE } from "./source";

const rawLog = createLog();

const DELAY_MS = 250;
const SAVE_EVERY = 25;
/** Au-delà, l'hôte est fermé : insister ne ferait qu'allonger la panne. */
const MAX_FAILURES_IN_A_ROW = 5;

export type BandaiTcgPlusHole = {
  /** Tirage et langue, `fr:dbscg:bt10-097`. */
  print: string;
  role: "art" | "back";
  cardDir: string;
  /** Face officielle du tirage exact : la preuve. */
  reference: string;
  candidates: readonly BandaiTcgPlusCard[];
};

export type BandaiTcgPlusFill = {
  written: number;
  unproven: number;
  known: number;
  failed: number;
};

/** Télécharge une image TCG+, sa marge transparente ôtée. */
export async function downloadBandaiTcgPlusImage(
  url: string,
): Promise<Buffer | null> {
  const raw = await downloadCardFaceBytes(url, {
    minBytes: 4_000,
    requireImage: true,
  });
  return raw ? trimTransparentMargin(raw) : null;
}

export async function writeBandaiTcgPlusFace(
  cardDir: string,
  role: "art" | "back",
  image: Buffer,
): Promise<string> {
  const name = `${role}.${BANDAI_TCG_PLUS_SOURCE}.webp`;
  mkdirSync(cardDir, { recursive: true });
  writeFileSync(path.join(cardDir, name), await toLosslessWebp(image));
  return name;
}

/** La candidate qui montre la même illustration que le témoin, ou `null`. */
export async function pickSameArt<T>(
  reference: Buffer,
  candidates: readonly { item: T; image: Buffer }[],
): Promise<{ item: T; image: Buffer; likeness: number } | null> {
  let best: { item: T; image: Buffer; likeness: number } | null = null;
  for (const candidate of candidates) {
    const likeness = await cardArtLikeness(reference, candidate.image);
    if (likeness == null || likeness < SAME_PRINT_FROM) continue;
    if (!best || likeness > best.likeness) best = { ...candidate, likeness };
  }
  return best;
}

export async function fillBandaiTcgPlusHoles(
  packId: string,
  holes: readonly BandaiTcgPlusHole[],
  opts: { delayMs?: number } = {},
): Promise<BandaiTcgPlusFill> {
  const stats = { written: 0, unproven: 0, known: 0, failed: 0 };
  /** Trou → candidates déjà comparées : rien n'est retéléchargé pour rien. */
  const ledgerFile = path.join(packLogsDir(packId), "tcgplus-compared.json");
  const compared =
    readJsonFileIfExists<Record<string, string>>(ledgerFile) ?? {};
  const images = createTtlCache<Buffer>({ ttlMs: 10 * 60_000, max: 24 });
  let failuresInARow = 0;

  const download = async (url: string): Promise<Buffer | null> => {
    const held = images.get(url);
    if (held) return held;
    const image = await downloadBandaiTcgPlusImage(url);
    if (image) images.set(url, image);
    failuresInARow = image ? 0 : failuresInARow + 1;
    await sleep(opts.delayMs ?? DELAY_MS);
    return image;
  };

  let done = 0;
  try {
    for (const hole of holes) {
      throwIfJobAborted();
      done += 1;
      if (done % 250 === 0) {
        rawLog.info(
          `   BANDAI TCG+ ${done}/${holes.length} — ${stats.written} posées`,
        );
      }
      if (done % SAVE_EVERY === 0) writeJsonFile(ledgerFile, compared);
      const urls = hole.candidates.flatMap((card) => {
        const url = hole.role === "art" ? card.image : card.back;
        return url ? [url] : [];
      });
      if (urls.length === 0) continue;
      const reference = readFileSync(hole.reference);
      const slot = `${hole.print}/${hole.role}`;
      const signature = `${reference.byteLength}:${hole.candidates.map((card) => card.id).join(",")}`;
      if (compared[slot] === signature) {
        stats.known += 1;
        continue;
      }
      const loaded: { item: string; image: Buffer }[] = [];
      for (const url of new Set(urls)) {
        const image = await download(url);
        if (image) loaded.push({ item: url, image });
        if (failuresInARow >= MAX_FAILURES_IN_A_ROW) {
          throw new Error(
            `${failuresInARow} images refusées de suite, ${stats.written} posées`,
          );
        }
      }
      const same = await pickSameArt(reference, loaded);
      if (same) {
        await writeBandaiTcgPlusFace(hole.cardDir, hole.role, same.image);
        stats.written += 1;
      } else if (loaded.length < new Set(urls).size) {
        // Une image manque : la bonne est peut-être celle-là.
        stats.failed += 1;
        continue;
      } else {
        stats.unproven += 1;
      }
      compared[slot] = signature;
    }
  } finally {
    writeJsonFile(ledgerFile, compared);
  }
  return stats;
}
