/**
 * Banc d'essai des masques : un détourage à la demande, pour n'importe quelle
 * carte d'un pack, sans rien écrire dans ses données. Le modèle est celui des
 * Syncs ; il se ferme de lui-même, il pèse plusieurs Go en mémoire.
 */
import sharp from "sharp";

import { runWithConcurrency } from "@/lib/async";
import { createTtlCache } from "@/lib/cache";
import { fileMtimeMs } from "@/lib/fs/dirs";
import {
  type CardCorrector,
  openCardCorrector,
} from "@/providers/shared/cardFoilMask/cardCorrector";
import { readWindow } from "@/providers/shared/cardFoilMask/cardSubjects";
import {
  foilMask,
  isClearSubject,
  MASK_FRAME,
  maskAgreement,
  type MaskLayout,
  needsSubject,
} from "@/providers/shared/cardFoilMask/foilMask";
import {
  type MeasuredLayout,
  measuredLayout,
  sameFrame,
  THUMB,
} from "@/providers/shared/cardFoilMask/measuredLayout";
import { printedShape } from "@/providers/shared/cardFoilMask/printedShape";
import {
  openSubjectCutter,
  type SubjectCutter,
} from "@/providers/shared/cardFoilMask/subjectModel";

const IDLE_CLOSE_MS = 2 * 60_000;

/** Changer la zone ou le bord ne refait pas le détourage. */
const subjects = createTtlCache<Uint8Array>({ ttlMs: 30 * 60_000, max: 24 });

let cutter: Promise<SubjectCutter> | null = null;
let corrector: Promise<CardCorrector> | null = null;
let closing: ReturnType<typeof setTimeout> | undefined;

async function closeCutter(): Promise<void> {
  const open = [cutter, corrector];
  cutter = null;
  corrector = null;
  for (const model of open) await (await model?.catch(() => null))?.close();
}

/** Garde le résultat, et ferme les modèles restés sans travail. */
async function computed(
  key: string,
  compute: () => Promise<Uint8Array>,
): Promise<Uint8Array> {
  const known = subjects.get(key);
  if (known) return known;
  clearTimeout(closing);
  try {
    const subject = await compute();
    subjects.set(key, subject);
    return subject;
  } catch (error) {
    await closeCutter();
    throw error;
  } finally {
    closing = setTimeout(() => void closeCutter(), IDLE_CLOSE_MS);
    closing.unref?.();
  }
}

const subjectKey = (face: string, { window, depicts }: MaskLayout) =>
  [face, fileMtimeMs(face), ...window, depicts].join("|");

const WHOLE_CARD = [0, 0, MASK_FRAME.width, MASK_FRAME.height] as const;

async function correctedSubjectOf(
  face: string,
  layout: MaskLayout,
  subject: Uint8Array,
  open: () => Promise<CardCorrector>,
): Promise<Uint8Array> {
  return computed(`${subjectKey(face, layout)}|corrected`, async () => {
    const card = await readWindow(face, WHOLE_CARD);
    corrector ??= open();
    return (await corrector).correct(card, subject, layout.window);
  });
}

async function subjectOf(
  face: string,
  layout: MaskLayout,
  open: () => Promise<SubjectCutter>,
): Promise<Uint8Array> {
  const { window, depicts } = layout;
  return computed(subjectKey(face, layout), async () => {
    const picture = await readWindow(face, window);
    cutter ??= open();
    return (await cutter).cut(
      picture,
      window[2] - window[0],
      window[3] - window[1],
      depicts,
    );
  });
}

/** Cartes lues pour mesurer un cadre : au-delà, la série n'apprend plus rien. */
const MEASURED_FACES = 160;
/** Une soixantaine de Ko par vignette : de quoi garder quelques séries. */
const thumbs = createTtlCache<Uint8Array>({ ttlMs: 10 * 60_000, max: 640 });

/** Image entière en RVB brut à cette taille ; `null` si elle est illisible. */
async function pixels(
  file: string,
  size: { width: number; height: number },
): Promise<Uint8Array | null> {
  try {
    return new Uint8Array(
      await sharp(file)
        .flatten({ background: "#fff" })
        .resize({ ...size, fit: "fill" })
        .toColourspace("srgb")
        .raw()
        .toBuffer(),
    );
  } catch {
    return null;
  }
}

async function thumbOf(file: string): Promise<Uint8Array | null> {
  const key = `${file}|${fileMtimeMs(file)}`;
  const known = thumbs.get(key);
  if (known) return known;
  const thumb = await pixels(file, THUMB);
  if (thumb) thumbs.set(key, thumb);
  return thumb;
}

/** Vignettes de `face` et des cartes de sa série qui se lisent. */
async function readSeries(face: string, others: readonly string[]) {
  const own = await thumbOf(face);
  if (!own) return null;
  const files = [...new Set(others)].filter((file) => file !== face);
  // Réparties sur toute la série : les voisines ont souvent la même couleur.
  const step = Math.max(1, files.length / MEASURED_FACES);
  const some = Array.from(
    { length: Math.min(files.length, MEASURED_FACES) },
    (_, i) => files[Math.floor(i * step)]!,
  );
  const read = await runWithConcurrency(some, 4, async (file) => {
    const thumb = await thumbOf(file);
    return thumb ? { file, thumb } : null;
  });
  return { own, series: read.filter((card) => card !== null) };
}

/** Cadre de `face`, mesuré sur les cartes de sa série ; `null` s'il est rare. */
export async function measureMaskLayout(
  face: string,
  others: readonly string[],
): Promise<MeasuredLayout | null> {
  const read = await readSeries(face, others);
  return (
    read &&
    measuredLayout(
      read.own,
      read.series.map(({ thumb }) => thumb),
    )
  );
}

/** Cartes comparées en grand pour lire les contours : 1,5 Mo chacune. */
const SHAPE_CARDS = 24;
const shapes = createTtlCache<Uint8Array>({ ttlMs: 30 * 60_000, max: 24 });

/** Ce que la série imprime par-dessus le dessin ; `null` si le cadre est rare. */
async function printedOn(
  face: string,
  others: readonly string[],
  window: MaskLayout["window"],
): Promise<Uint8Array | null> {
  const key = [face, fileMtimeMs(face), ...window].join("|");
  const known = shapes.get(key);
  if (known) return known;
  const read = await readSeries(face, others);
  const own = await pixels(face, MASK_FRAME);
  if (!read || !own) return null;
  const near = sameFrame(
    read.own,
    read.series.map(({ thumb }) => thumb),
  ).slice(0, SHAPE_CARDS);
  const cards = await runWithConcurrency(near, 4, (at) =>
    pixels(read.series[at]!.file, MASK_FRAME),
  );
  const sisters = cards.filter((card) => card !== null);
  if (sisters.length === 0) return null;
  const shape = printedShape(own, sisters, window);
  shapes.set(key, shape);
  return shape;
}

export type MaskLabResult = {
  /** Masque calculé, en `data:` : il n'est rangé nulle part. */
  mask: string;
  /** Une Sync le garderait-elle ? */
  clear: boolean;
  /** Accord avec chaque masque existant, dans l'ordre reçu (`null` : illisible). */
  agreement: (number | null)[];
};

/** Masque de la carte `face` pour cette mise en page, comparé aux existants. */
export async function runMaskLab(opts: {
  face: string;
  layout: MaskLayout;
  existing: readonly (string | null)[];
  /** Cartes de la même série, quand le pack ne déclare pas ce qu'il imprime. */
  series?: readonly string[];
  /** Faire relire le détourage par le modèle qui voit la carte entière. */
  corrected?: boolean;
  open?: () => Promise<SubjectCutter>;
  openCorrector?: () => Promise<CardCorrector>;
}): Promise<MaskLabResult> {
  const { face, layout, existing, series } = opts;
  const first = needsSubject(layout)
    ? await subjectOf(face, layout, opts.open ?? openSubjectCutter)
    : null;
  // Ce modèle n'a appris que des personnages.
  const subject =
    first && opts.corrected && !layout.depicts
      ? await correctedSubjectOf(
          face,
          layout,
          first,
          opts.openCorrector ?? openCardCorrector,
        )
      : first;
  const printed =
    subject && series ? await printedOn(face, series, layout.window) : null;
  const mask = foilMask(layout, subject ?? [], printed);
  const webp = await sharp(Buffer.from(mask), {
    raw: { ...MASK_FRAME, channels: 1 },
  })
    .webp({ lossless: true })
    .toBuffer();
  const agreement = await Promise.all(
    existing.map(async (file) => {
      if (!file) return null;
      try {
        const official = await sharp(file)
          .flatten({ background: "#000" })
          .resize({ ...MASK_FRAME, fit: "fill" })
          .toColourspace("b-w")
          .raw()
          .toBuffer();
        return maskAgreement(mask, official, layout.window);
      } catch {
        return null;
      }
    }),
  );
  return {
    mask: `data:image/webp;base64,${webp.toString("base64")}`,
    clear: subject
      ? isClearSubject(subject, layout.window[2] - layout.window[0])
      : true,
    agreement,
  };
}
