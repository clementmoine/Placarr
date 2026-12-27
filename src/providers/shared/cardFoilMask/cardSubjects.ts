/**
 * Masques détourés par une Sync, pour n'importe quel pack. Les détourages sont
 * gardés dans son `staging/` : un calcul par scan. Le temps est compté, une Sync
 * reprend là où la précédente s'est arrêtée.
 */
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";

import sharp from "sharp";

import { fileMtimeMs } from "@/lib/fs/dirs";
import { packStagingDir } from "@/lib/packPaths";

import {
  foilMask,
  isClearSubject,
  MASK_FRAME,
  type MaskLayout,
  needsSubject,
  type PixelBox,
} from "./foilMask";
import {
  openSubjectCutter,
  SUBJECT_MODEL,
  type SubjectCutter,
} from "./subjectModel";

/** Temps de calcul accordé à une Sync. */
const BUDGET_MS = 45 * 60_000;

/** `later` : plus de temps cette fois ; `unclear` : pas de sujet net. */
export type SubjectMask = Uint8Array | "later" | "unclear";

export type SubjectOptions = {
  budgetMs?: number;
  /** Modèle déjà présent ailleurs, pour un essai hors Sync. */
  modelDir?: string;
  signal?: AbortSignal;
};

/** Partie `window` d'un scan, ramené au cadre commun. */
export async function readWindow(
  face: string,
  [left, top, right, bottom]: PixelBox,
): Promise<Buffer> {
  const { data, info } = await sharp(face)
    .flatten({ background: "#fff" })
    .toColourspace("srgb")
    .resize({ ...MASK_FRAME, fit: "fill" })
    .raw()
    .toBuffer({ resolveWithObject: true });
  return sharp(data, { raw: info })
    .extract({ left, top, width: right - left, height: bottom - top })
    .raw()
    .toBuffer();
}

export function cardSubjects(
  opts: SubjectOptions & {
    packId: string;
    /** Détourages relus à l'œil, justes bien que le contrôle les refuse. */
    reviewed?: ReadonlySet<string>;
  },
) {
  const deadline = Date.now() + (opts.budgetMs ?? BUDGET_MS);
  // Ouvert à la première carte à calculer : le plus souvent, il n'y en a pas.
  let cutter: Promise<SubjectCutter> | null = null;
  const dir = path.join(
    packStagingDir(opts.packId),
    "foil-subjects",
    SUBJECT_MODEL.version,
  );

  async function subjectOf(
    cardId: string,
    face: string,
    window: PixelBox,
    depicts?: MaskLayout["depicts"],
  ): Promise<SubjectMask> {
    const width = window[2] - window[0];
    const height = window[3] - window[1];
    const file = path.join(
      dir,
      `${[cardId, depicts].filter(Boolean).join(".")}.png`,
    );
    const kept =
      existsSync(file) && fileMtimeMs(file) >= fileMtimeMs(face)
        ? await sharp(file).toColourspace("b-w").raw().toBuffer()
        : null;
    let subject: Uint8Array;
    // Une autre taille vient d'un ancien cadrage : à refaire.
    if (kept?.length === width * height) {
      subject = kept;
    } else {
      if (Date.now() > deadline) return "later";
      const picture = await readWindow(face, window);
      cutter ??= openSubjectCutter({
        dir: opts.modelDir,
        signal: opts.signal,
      });
      subject = await (await cutter).cut(picture, width, height, depicts);
      mkdirSync(path.dirname(file), { recursive: true });
      await sharp(Buffer.from(subject), { raw: { width, height, channels: 1 } })
        .png()
        .toFile(file);
    }
    return opts.reviewed?.has(cardId) || isClearSubject(subject, width)
      ? subject
      : "unclear";
  }

  return {
    /** Le sujet seul, 255 dessus, dans la partie `window` de la carte. */
    subjectOf,
    /** Le foil de la carte, d'après sa mise en page. */
    async maskOf(
      cardId: string,
      face: string,
      layout: MaskLayout,
    ): Promise<SubjectMask> {
      if (!needsSubject(layout)) return foilMask(layout);
      const subject = await subjectOf(
        cardId,
        face,
        layout.window,
        layout.depicts,
      );
      return typeof subject === "string" ? subject : foilMask(layout, subject);
    },
    async close() {
      const open = await cutter?.catch(() => null);
      await open?.close();
    },
  };
}

/** Écrit un masque du cadre commun, sans perte. */
export async function writeFoilMask(
  file: string,
  mask: Uint8Array,
): Promise<void> {
  mkdirSync(path.dirname(file), { recursive: true });
  await sharp(Buffer.from(mask), { raw: { ...MASK_FRAME, channels: 1 } })
    .webp({ lossless: true })
    .toFile(file);
}
