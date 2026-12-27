/**
 * Banc d'essai des masques : un détourage à la demande, pour n'importe quelle
 * carte d'un pack, sans rien écrire dans ses données. Le modèle est celui des
 * Syncs ; il se ferme de lui-même, il pèse plusieurs Go en mémoire.
 */
import sharp from "sharp";

import { createTtlCache } from "@/lib/cache";
import { fileMtimeMs } from "@/lib/fs/dirs";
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
  openSubjectCutter,
  type SubjectCutter,
} from "@/providers/shared/cardFoilMask/subjectModel";

const IDLE_CLOSE_MS = 2 * 60_000;

/** Changer la zone ou le bord ne refait pas le détourage. */
const subjects = createTtlCache<Uint8Array>({ ttlMs: 30 * 60_000, max: 24 });

let cutter: Promise<SubjectCutter> | null = null;
let closing: ReturnType<typeof setTimeout> | undefined;

async function closeCutter(): Promise<void> {
  const open = cutter;
  cutter = null;
  await (await open?.catch(() => null))?.close();
}

async function subjectOf(
  face: string,
  { window, depicts }: MaskLayout,
  open: () => Promise<SubjectCutter>,
): Promise<Uint8Array> {
  const key = [face, fileMtimeMs(face), ...window, depicts].join("|");
  const known = subjects.get(key);
  if (known) return known;
  clearTimeout(closing);
  try {
    const picture = await readWindow(face, window);
    cutter ??= open();
    const subject = await (
      await cutter
    ).cut(picture, window[2] - window[0], window[3] - window[1], depicts);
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
  open?: () => Promise<SubjectCutter>;
}): Promise<MaskLabResult> {
  const { face, layout, existing } = opts;
  const subject = needsSubject(layout)
    ? await subjectOf(face, layout, opts.open ?? openSubjectCutter)
    : null;
  const mask = foilMask(layout, subject ?? []);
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
