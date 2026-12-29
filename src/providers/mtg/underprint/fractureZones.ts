/**
 * Fracture foil : l'éditeur publie chaque illustration en foil ordinaire,
 * montrée à plat, puis en fracture. Quand Magic Online n'a pas son masque, la
 * zone brillante se mesure sur les cartes d'une même extension, qui portent le
 * même reflet. Une extension mal expliquée est laissée entière : un reflet qui
 * s'éteint au centre y percerait de faux trous.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { parsePrintKey, printCardFolder } from "@/core/identify/printKey";
import { writeFileAtomic } from "@/lib/fs/writeFileAtomic";
import { cardDiskIdFromPrintKey } from "@/lib/packAssetUrls";
import { packCardDir } from "@/lib/packPaths";
import {
  type ColorPlanes,
  commonFoil,
} from "@/providers/shared/cardFoilMask/commonFoil";

import { MTG_PACK_ID } from "../pack";
import type { UnderprintLedger } from "./maskLedger";

const SIZE = { width: 488, height: 680 } as const;
/** Il faut assez de cartes pour séparer le reflet des dessins. */
const MIN_CARDS = 6;
/**
 * Mesuré le 2026-12-28 sur sept extensions : 0,94 au pire pour Aetherdrift, aux
 * zones nettes ; de 0,74 à 0,84 pour les autres, trouées au centre.
 */
const MIN_EXPLAINED = 0.9;
const VERSION = "1";

export type FractureReport = {
  written: number;
  kept: number;
  /** Extensions laissées sans masque. */
  refused: string[];
};

function readFace(printKey: string): Buffer | null {
  const disk = cardDiskIdFromPrintKey(printKey, "en");
  if (!disk) return null;
  const dir = packCardDir(MTG_PACK_ID, disk);
  const file = ["art.scryfall.jpg", "art.scryfall.png"]
    .map((name) => path.join(dir, name))
    .find((name) => existsSync(name));
  return file ? readFileSync(file) : null;
}

async function colorPlanes(face: Buffer): Promise<ColorPlanes> {
  const { default: sharp } = await import("sharp");
  const raw = await sharp(face)
    .flatten({ background: "#fff" })
    .toColourspace("srgb")
    .resize(SIZE.width, SIZE.height, { fit: "fill" })
    .raw()
    .toBuffer();
  const plane = (channel: number) =>
    Float32Array.from(
      { length: SIZE.width * SIZE.height },
      (_, i) => raw[i * 3 + channel]! / 255,
    );
  return [plane(0), plane(1), plane(2)];
}

/** Modifie `ledger.measured` sur place. */
export async function measureFractureZones(input: {
  /** Tirage fracture → même illustration en foil ordinaire. */
  twins: Readonly<Record<string, string>>;
  ledger: UnderprintLedger;
  root: string;
}): Promise<FractureReport> {
  const { ledger, root } = input;
  const before = ledger.measured ?? {};
  const measured: UnderprintLedger["measured"] = {};
  const report: FractureReport = { written: 0, kept: 0, refused: [] };
  const sets = new Map<string, [string, string][]>();
  for (const [key, plain] of Object.entries(input.twins)) {
    if (ledger.masks[key]) continue;
    const set = parsePrintKey(key)!.set;
    sets.set(set, [...(sets.get(set) ?? []), [key, plain]]);
  }
  for (const [set, twins] of sets) {
    const faces = twins.flatMap(([key, plain]) => {
      const pair = [readFace(plain), readFace(key)] as const;
      return pair[0] && pair[1]
        ? [{ key, plain: pair[0], shiny: pair[1] }]
        : [];
    });
    if (faces.length < MIN_CARDS) {
      report.refused.push(set);
      continue;
    }
    const hash = createHash("sha256").update(VERSION);
    for (const { plain, shiny } of faces) hash.update(plain).update(shiny);
    const stamp = hash.digest("hex");
    if (
      faces.every(({ key }) => {
        const entry = before[key];
        return (
          entry?.stamp === stamp && existsSync(path.join(root, entry.file))
        );
      })
    ) {
      for (const { key } of faces) measured[key] = before[key]!;
      report.kept += faces.length;
      continue;
    }
    const { zones, explained } = commonFoil(
      await Promise.all(
        faces.map(async ({ plain, shiny }) => ({
          plain: await colorPlanes(plain),
          shiny: await colorPlanes(shiny),
        })),
      ),
      SIZE.width,
      SIZE.height,
    );
    if (explained < MIN_EXPLAINED) {
      report.refused.push(set);
      continue;
    }
    const { default: sharp } = await import("sharp");
    for (const [i, { key }] of faces.entries()) {
      const print = parsePrintKey(key)!;
      const file = `fracture/${set}/${printCardFolder(print.number, print.grouping)}.webp`;
      const pixels = Uint8Array.from(zones[i]!, (value) => value * 255);
      writeFileAtomic(
        path.join(root, file),
        await sharp(pixels, { raw: { ...SIZE, channels: 1 } })
          .webp({ quality: 90 })
          .toBuffer(),
      );
      measured[key] = {
        file,
        source: `https://scryfall.com/card/${set}/${print.number}`,
        observed: new Date().toISOString(),
        stamp,
      };
      report.written += 1;
    }
  }
  ledger.measured = measured;
  return report;
}
