/**
 * Retrouve chez TCG Live l'illustration nette d'un scan de carte, et redresse
 * ce scan sur elle.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";

import sharp from "sharp";

import { createTtlCache } from "@/lib/cache";

import {
  listPokemonArtFiles,
  pokemonFaceSourceOf,
} from "../../disk/faceChoice";
import { pokemonLiveCardDir } from "../../disk/paperCardDisk";
import {
  alignFace,
  correlation,
  toGray,
  warpFace,
  type RawImage,
} from "./faceAlign";
import type { FaceBox } from "./reprintFace";

/** Corps de la carte, sous l'illustration, sur une image de 100 × 140. */
const BODY_BOX = [10, 76, 90, 122] as const;
/** Relevé sur 302 scans : 89 au plus pour la bonne carte, 189 pour Magnéti 2018
 *  (Métal) face au Magnéti de TCG Live (Électrique). */
const MAX_TINT_GAP = 130;
/**
 * Relevé sur les séries de 2011 à 2026 : la bonne illustration va de 0,49 (foil
 * très clair, dessin noyé) à 1,00 ; une autre pose du même Pokémon monte à 0,59.
 * Un score moyen n'est donc cru que s'il distance nettement le suivant.
 */
const SURE_SIMILARITY = 0.7;
const MIN_SIMILARITY = 0.45;
const MIN_LEAD = 0.2;
/** Deux faces nettes de la même illustration, tampon de l'éditeur compris. */
const SAME_ART = 0.93;
/** Illustration d'une carte moderne, sans le nom ni le cadre. */
const ART_BOX: FaceBox = [0.11, 0.115, 0.89, 0.465];
const ALIGN_LEVELS = [
  { width: 92, height: 128, step: 0.016 },
  { width: 183, height: 256, step: 0.005 },
  { width: 366, height: 512, step: 0.0015 },
];

/** Une face TCG Live revient pour chaque carte du même Pokémon. */
const liveLooks = createTtlCache<{
  signature: ArrayLike<number>;
  tint: [number, number];
}>({ ttlMs: 3_600_000, max: 4_000 });

export type LiveArt = { bundle: string; file: string };

export async function loadImage(
  file: string,
  size?: { width: number; height: number },
): Promise<RawImage> {
  let image = sharp(file).removeAlpha().toColourspace("srgb");
  if (size) image = image.resize({ ...size, fit: "fill" });
  const { data, info } = await image
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height, channels: 3 };
}

/** Même image, à une autre taille. */
export async function resizeImage(
  image: RawImage,
  size: { width: number; height: number },
): Promise<RawImage> {
  const { width, height, channels } = image;
  const data = await sharp(Buffer.from(image.data as Uint8Array), {
    raw: { width, height, channels },
  })
    .resize({ ...size, fit: "fill" })
    .raw()
    .toBuffer();
  return { data, ...size, channels };
}

async function artSignature(file: string): Promise<ArrayLike<number>> {
  const size = { width: 200, height: 280 };
  const face = await loadImage(file, size);
  const left = Math.round(ART_BOX[0] * size.width);
  const top = Math.round(ART_BOX[1] * size.height);
  const { data } = await sharp(Buffer.from(face.data as Uint8Array), {
    raw: { ...size, channels: 3 },
  })
    .extract({
      left,
      top,
      width: Math.round(ART_BOX[2] * size.width) - left,
      height: Math.round(ART_BOX[3] * size.height) - top,
    })
    .resize(32, 20, { fit: "fill" })
    .raw()
    .toBuffer({ resolveWithObject: true });
  return toGray({ data, width: 32, height: 20, channels: 3 }).data;
}

/** Teinte du corps de carte, donc du type : rouge-vert, puis bleu-jaune. */
async function bodyTint(file: string): Promise<[number, number]> {
  const { data } = await loadImage(file, { width: 100, height: 140 });
  const [x0, y0, x1, y1] = BODY_BOX;
  const sum = [0, 0, 0];
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      for (let c = 0; c < 3; c += 1) sum[c]! += data[3 * (y * 100 + x) + c]!;
    }
  }
  const [r, g, b] = sum.map((value) => value / ((x1 - x0) * (y1 - y0)));
  return [r! - g!, b! - (r! + g!) / 2];
}

async function liveLook(file: string) {
  const hit = liveLooks.get(file);
  if (hit) return hit;
  const look = {
    signature: await artSignature(file),
    tint: await bodyTint(file),
  };
  liveLooks.set(file, look);
  return look;
}

/** Une même illustration sert parfois à deux types : ce sont deux cartes. */
export function isSameType(
  a: readonly [number, number],
  b: readonly [number, number],
): boolean {
  return Math.hypot(a[0] - b[0], a[1] - b[1]) < MAX_TINT_GAP;
}

/** Face TCG Live d'une carte (`sv3_fr_038`), dans la langue demandée. */
export function liveArt(bundle: string, lang: string): LiveArt | null {
  const id = /^(.+)_[a-z]+_(\d+)$/.exec(bundle);
  if (!id) return null;
  const dir = pokemonLiveCardDir({ setId: id[1]!, lang, localId: id[2]! });
  const file = path.join(dir, "art.webp");
  return existsSync(file)
    ? { bundle: `${id[1]}_${lang}_${id[2]}`, file }
    : null;
}

/** Faces TCG Live des cartes de ce nom, dans cette langue. */
export function liveArtsByName(
  db: DatabaseSync,
  name: string,
  lang: string,
): LiveArt[] {
  const rows = db
    .prepare(
      `SELECT DISTINCT bundle_stem AS bundle FROM live_cards
        WHERE lang = ? AND ${lang === "fr" ? "name_fr" : "name_en"} = ?`,
    )
    .all(lang, name) as { bundle: string }[];
  return rows.flatMap(({ bundle }) => liveArt(bundle, lang) ?? []);
}

/** La ressemblance suffit-elle, face à la meilleure illustration différente ? */
export function isSureMatch(similarity: number, runnerUp: number): boolean {
  if (similarity >= SURE_SIMILARITY) return true;
  return similarity >= MIN_SIMILARITY && similarity - runnerUp >= MIN_LEAD;
}

export type Reprint = LiveArt & {
  similarity: number;
  /** Autres cartes TCG Live de la même illustration. */
  twins: LiveArt[];
};

export async function findReprint(
  scanFile: string,
  candidates: readonly LiveArt[],
): Promise<Reprint | null> {
  const wanted = await artSignature(scanFile);
  const tint = await bodyTint(scanFile);
  const ranked: (LiveArt & {
    signature: ArrayLike<number>;
    similarity: number;
  })[] = [];
  for (const candidate of candidates) {
    const { signature, tint: liveTint } = await liveLook(candidate.file);
    if (!isSameType(tint, liveTint)) continue;
    const similarity = correlation(wanted, signature);
    ranked.push({ ...candidate, signature, similarity });
  }
  ranked.sort((a, b) => b.similarity - a.similarity);
  const [best, ...others] = ranked;
  if (!best) return null;
  const isTwin = (row: { signature: ArrayLike<number> }) =>
    correlation(best.signature, row.signature) >= SAME_ART;
  const runnerUp = others.find((row) => !isTwin(row))?.similarity ?? 0;
  if (!isSureMatch(best.similarity, runnerUp)) return null;
  const art = ({ bundle, file }: LiveArt): LiveArt => ({ bundle, file });
  const same = [best, ...others.filter(isTwin)].map(art);
  // Une carte d'extension a sa version reverse ; une version à part (ligue,
  // boîte) n'en a pas et porte souvent un tampon : elle ne donne pas la face.
  const face =
    same.find(({ file }) =>
      existsSync(path.join(path.dirname(file), "mask-ph.webp")),
    ) ?? same[0]!;
  return {
    ...face,
    similarity: best.similarity,
    twins: same.filter((row) => row !== face),
  };
}

/** Pose qui ramène un scan sur une autre image de la même carte. */
export async function scanPose(
  scanFile: string,
  cleanFile: string,
): Promise<ReturnType<typeof alignFace>> {
  const levels = await Promise.all(
    ALIGN_LEVELS.map(async ({ step, ...level }) => ({
      step,
      scan: toGray(await loadImage(scanFile, level)),
      clean: toGray(await loadImage(cleanFile, level)),
    })),
  );
  return alignFace(levels);
}

export async function alignedScan(
  scanFile: string,
  cleanFile: string,
  size: { width: number; height: number },
): Promise<RawImage> {
  const { pose } = await scanPose(scanFile, cleanFile);
  const scan = await loadImage(scanFile, size);
  return warpFace(scan, pose, size.width, size.height);
}

/** Scans du dossier, du plus grand au plus petit, sans nos propres faces. */
export async function listScans(
  cardDir: string,
): Promise<{ file: string; pixels: number }[]> {
  const scans: { file: string; pixels: number }[] = [];
  for (const name of listPokemonArtFiles(cardDir)) {
    const source = pokemonFaceSourceOf(name);
    if (source === "reconstructed" || source === "live") continue;
    const file = path.join(cardDir, name);
    const { width = 0, height = 0 } = await sharp(file).metadata();
    scans.push({ file, pixels: width * height });
  }
  return scans.sort((a, b) => b.pixels - a.pixels);
}
