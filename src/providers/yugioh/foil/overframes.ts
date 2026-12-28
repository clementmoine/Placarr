/**
 * Illustrations débordantes de Master Duel (`sources/masterduel.ts`) : leurs
 * images pour l'affichage, et le tirage imprimé de chacune.
 *
 * Le jeu désigne une carte, pas un tirage. Un tirage n'est relié que si sa face
 * montre le même dessin : corrélation des contours, échelle et décalage libres.
 * Sur les faces du 2026-12-27, les six bonnes donnent 0,60 à 0,68 et les
 * tirages au dessin ordinaire 0,06 à 0,25.
 */
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";

import sharp from "sharp";

import { runWithConcurrency } from "@/lib/async";
import { fileMtimeMs } from "@/lib/fs/dirs";
import { readJsonFileIfExists, writeJsonFile } from "@/lib/fs/jsonFile";
import { assetsCardUrl } from "@/lib/packAssetUrls";
import {
  foilPackDir,
  packCardDir,
  packSyncedSourcePath,
} from "@/lib/packPaths";

import { YUGIOH_PACK_ID } from "../pack";
import { formatYugiohReference } from "../printKey";
import type { CataloguePrint } from "./syncFoilMasks";

/** Nom, dans le dossier d'une carte, de l'illustration du jeu sans son texte. */
export const ILLUSTRATION_FILE = "art.masterduel.illustration.webp";
/** Entre les deux groupes mesurés, plus près de celui des bonnes. */
const SAME_ART = 0.45;
const MATCH_VERSION = 1;
const ASSETS = `/assets/${YUGIOH_PACK_ID}`;

/** Carte de 59 × 86 mm : le jeu range la sienne dans un rectangle 1 × 2. */
const CARD_RATIO = 59 / 86;
const GRID = { width: 160, height: 234 };
/** Bande de l'illustration : ni le nom, ni la boîte de texte. */
const BAND = { left: 6, right: 154, top: 24, bottom: 170 };

type Placement = { sx: number; sy: number; dx: number; dy: number };

async function outlines(file: string): Promise<Float64Array> {
  const { width, height } = GRID;
  // Deux passes : `sharp` réduit avant de retirer l'alpha, ce qui effacerait le
  // personnage, transparent dans l'image du jeu.
  const opaque = await sharp(file).removeAlpha().png().toBuffer();
  const grey = await sharp(opaque)
    .resize(width, height, { fit: "fill" })
    .greyscale()
    .raw()
    .toBuffer();
  const out = new Float64Array(width * height);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      out[i] = Math.hypot(
        grey[i + 1]! - grey[i - 1]!,
        grey[i + width]! - grey[i - width]!,
      );
    }
  }
  return out;
}

function correlation(a: Float64Array, b: Float64Array, at: Placement): number {
  const { width, height } = GRID;
  let [n, sa, sb, saa, sbb, sab] = [0, 0, 0, 0, 0, 0];
  for (let y = BAND.top; y < BAND.bottom; y++) {
    const v = Math.round((y - height / 2) * at.sy + height / 2 + at.dy);
    if (v < 1 || v > height - 2) continue;
    for (let x = BAND.left; x < BAND.right; x++) {
      const u = Math.round((x - width / 2) * at.sx + width / 2 + at.dx);
      if (u < 1 || u > width - 2) continue;
      const p = a[y * width + x]!;
      const q = b[v * width + u]!;
      n += 1;
      sa += p;
      sb += q;
      saa += p * p;
      sbb += q * q;
      sab += p * q;
    }
  }
  const spread = (saa - (sa * sa) / n) * (sbb - (sb * sb) / n);
  return spread > 0 ? (sab - (sa * sb) / n) / Math.sqrt(spread) : 0;
}

const around = (center: number, step: number, reach: number) =>
  Array.from({ length: 2 * reach + 1 }, (_, i) => center + (i - reach) * step);

/** Ressemblance de deux dessins, de 0 à 1, au meilleur recalage. */
function likeness(a: Float64Array, b: Float64Array): number {
  let best = { score: -1, sx: 1, sy: 1, dx: 0, dy: 0 };
  const search = (from: Placement, scale: number, shift: number, k: number) => {
    for (const sx of around(from.sx, scale, k))
      for (const sy of around(from.sy, scale, k))
        for (const dx of around(from.dx, shift, k))
          for (const dy of around(from.dy, shift, k)) {
            const score = correlation(a, b, { sx, sy, dx, dy });
            if (score > best.score) best = { score, sx, sy, dx, dy };
          }
  };
  search(best, 0.02, 2, 2);
  search({ ...best }, 0.01, 1, 1);
  return best.score;
}

export async function sameArtScore(
  face: string,
  illustration: string,
): Promise<number> {
  return likeness(await outlines(face), await outlines(illustration));
}

const imageOf = (id: string) => `overframe/${id}.webp`;
const cutoutOf = (id: string) => `overframe/${id}-detourage.webp`;

/**
 * L'image du jeu au format d'une carte, opaque, et sa transparence à part en
 * niveaux de gris : le personnage y est noir, le reste blanc, comme le client
 * l'attend.
 */
export async function writeOverframeImages(
  source: string,
  dir: string,
  id: string,
): Promise<void> {
  const image = path.join(dir, imageOf(id));
  const cutout = path.join(dir, cutoutOf(id));
  const made = Math.min(fileMtimeMs(image), fileMtimeMs(cutout));
  if (existsSync(image) && made >= fileMtimeMs(source)) return;
  mkdirSync(path.dirname(image), { recursive: true });
  const { height } = await sharp(source).metadata();
  // Couleur et alpha séparés avant de redimensionner : voir `outlines`.
  for (const [plane, target] of [
    [sharp(source).extractChannel("alpha"), cutout],
    [sharp(source).removeAlpha(), image],
  ] as const) {
    await sharp(await plane.png().toBuffer())
      .resize(Math.round(height * CARD_RATIO), height, { fit: "fill" })
      .webp({ lossless: true })
      .toFile(target);
  }
}

type Illustration = {
  passcode: string | null;
  /** Image et détourage du jeu, sous le dossier foil du pack. */
  art: string;
};
type MatchIndex = {
  version: number;
  /** Ressemblance par illustration et par face, et date de la face lue. */
  faces: Record<string, { score: number; readAt: number }>;
  /** Tirages reliés, par illustration : `printKey` puis langue. */
  prints: Record<string, { printKey: string; lang: string }[]>;
};
export type FoilSample = {
  imageUrl: string;
  maskUrl: string;
  label: string;
};
export type OverframeRun = { linked: number; prints: number; apart: string[] };

const diskId = ({ setCode, lang, number }: CataloguePrint) => ({
  set: setCode,
  lang,
  card: number ?? "",
});

/**
 * Relie chaque illustration à ses tirages, y dépose l'image du jeu comme face
 * de plus, et écrit les exemples de la galerie des foils.
 */
export async function syncOverframes(opts: {
  illustrations: Readonly<Record<string, Illustration>>;
  prints: readonly CataloguePrint[];
  nameOf: (passcode: string) => string | undefined;
}): Promise<OverframeRun> {
  const foilDir = foilPackDir(YUGIOH_PACK_ID);
  const textures = path.join(foilDir, "textures");
  const indexPath = packSyncedSourcePath(
    YUGIOH_PACK_ID,
    "masterduel-overframe-prints.json",
  );
  const known = readJsonFileIfExists<MatchIndex>(indexPath);
  const seen = known?.version === MATCH_VERSION ? known.faces : {};
  const index: MatchIndex = { version: MATCH_VERSION, faces: {}, prints: {} };

  const byCard = Map.groupBy(opts.prints, ({ card }) => card?.passcode ?? "");
  const entries = Object.entries(opts.illustrations);
  const linked = new Map<string, CataloguePrint[]>();
  await runWithConcurrency(entries, 2, async ([id, { passcode, art }]) => {
    const source = path.join(foilDir, art);
    if (!existsSync(source)) return;
    await writeOverframeImages(source, textures, id);
    let drawing: Float64Array | null = null;
    for (const print of (passcode && byCard.get(passcode)) || []) {
      const dir = packCardDir(YUGIOH_PACK_ID, diskId(print));
      const face = path.join(dir, print.art);
      const readAt = fileMtimeMs(face);
      if (!readAt || print.art === ILLUSTRATION_FILE) continue;
      const key = `${id} ${print.printKey} ${print.lang} ${print.art}`;
      let row = seen[key];
      if (row?.readAt !== readAt) {
        drawing ??= await outlines(source);
        const score = await outlines(face).then(
          (shown) => likeness(shown, drawing!),
          // Face illisible : ce tirage n'est pas prouvé.
          () => 0,
        );
        row = { score: Number(score.toFixed(3)), readAt };
      }
      index.faces[key] = row;
      if (row.score < SAME_ART) continue;
      linked.set(id, [...(linked.get(id) ?? []), print]);
      (index.prints[id] ??= []).push({
        printKey: print.printKey,
        lang: print.lang,
      });
      const target = path.join(dir, ILLUSTRATION_FILE);
      const image = path.join(textures, imageOf(id));
      if (fileMtimeMs(target) < fileMtimeMs(image)) copyFileSync(image, target);
    }
  });
  writeJsonFile(indexPath, index);

  const reference = (print: CataloguePrint) =>
    formatYugiohReference(print.setCode, print.number ?? "");
  const overframes = entries.flatMap(([id, { passcode }]) => {
    if (!existsSync(path.join(textures, imageOf(id)))) return [];
    const print = linked.get(id)?.[0];
    const name = (passcode && opts.nameOf(passcode)) || id;
    return {
      proven: Boolean(print),
      sample: {
        imageUrl: `${ASSETS}/textures/${imageOf(id)}`,
        maskUrl: `${ASSETS}/textures/${cutoutOf(id)}`,
        label: print ? `${name} · ${reference(print)}` : name,
      },
    };
  });
  // Une carte ordinaire d'abord, puis les tirages prouvés.
  const plain = entries
    .flatMap(([, { passcode }]) => (passcode && byCard.get(passcode)) || [])
    .find((print) => print.art === "art.ygoprodeck.webp");
  const samples: FoilSample[] = [
    ...(plain
      ? [
          {
            imageUrl: assetsCardUrl(YUGIOH_PACK_ID, diskId(plain), plain.art),
            maskUrl: `${ASSETS}/full_foil_mask.webp`,
            label: reference(plain),
          },
        ]
      : []),
    ...overframes.filter(({ proven }) => proven).map(({ sample }) => sample),
    ...overframes.filter(({ proven }) => !proven).map(({ sample }) => sample),
  ];
  writeJsonFile(path.join(foilDir, "samples.json"), { samples });
  return {
    linked: linked.size,
    prints: [...linked.values()].flat().length,
    apart: entries.flatMap(([id]) => (linked.has(id) ? [] : [id])),
  };
}
