/**
 * Corrige une première silhouette en regardant la carte entière : sur un cadre
 * que la série n'a pas permis de mesurer, le détourage prend souvent le texte et
 * les bords avec le personnage. Quand la fenêtre du dessin est connue, le
 * détourage seul reste meilleur.
 */
import path from "node:path";

import type { InferenceSession } from "onnxruntime-node";
import sharp from "sharp";

import { modelsDir } from "@/lib/runtimeData";
import { runServerOrtExclusive } from "@/lib/server/ortExclusive";

import { MASK_FRAME, type PixelBox } from "./foilMask";
import { ensureModelFile, openSession } from "./modelFile";
import SUBJECT_MODEL from "./subjectModel.json";
import { dropEdgeCrumbs, subjectShape } from "./subjectShape";

/** Image que le modèle regarde. */
const WIDTH = 736;
const HEIGHT = 1024;
const AREA = WIDTH * HEIGHT;
/** Pente autour de 0,5 : un gris du modèle est une hésitation, pas un demi-personnage. */
const CONTRAST = 3;

/** `card` : carte entière en RVB brut, au cadre commun ; `subject` : 0 à 255 dans `window`. */
export async function correctSubject(
  session: InferenceSession,
  card: Buffer,
  subject: Uint8Array,
  [left, top, right, bottom]: PixelBox,
): Promise<Uint8Array> {
  const { Tensor } = await import("onnxruntime-node");
  const pixels = await sharp(card, { raw: { ...MASK_FRAME, channels: 3 } })
    .resize(WIDTH, HEIGHT, { fit: "fill", kernel: "lanczos3" })
    .raw()
    .toBuffer();
  const image = new Float32Array(3 * AREA);
  for (let i = 0; i < AREA; i += 1) {
    for (let c = 0; c < 3; c += 1)
      image[c * AREA + i] = pixels[3 * i + c]! / 255;
  }

  const size = { width: right - left, height: bottom - top };
  const whole = Buffer.alloc(MASK_FRAME.width * MASK_FRAME.height);
  for (let y = 0; y < size.height; y += 1) {
    whole.set(
      subject.subarray(y * size.width, (y + 1) * size.width),
      (top + y) * MASK_FRAME.width + left,
    );
  }
  const first = await sharp(whole, { raw: { ...MASK_FRAME, channels: 1 } })
    .resize(WIDTH, HEIGHT, { fit: "fill", kernel: "linear" })
    .toColourspace("b-w")
    .raw()
    .toBuffer();

  const read = await runServerOrtExclusive(() =>
    session.run({
      image: new Tensor("float32", image, [1, 3, HEIGHT, WIDTH]),
      hint: new Tensor(
        "float32",
        Float32Array.from(first, (value) => value / 255),
        [1, 1, HEIGHT, WIDTH],
      ),
    }),
  );
  const sure = Uint8Array.from(read.subject!.data as Float32Array, (p) =>
    Math.min(255, Math.max(0, 255 * ((p - 0.5) * CONTRAST + 0.5))),
  );
  const framed = await sharp(Buffer.from(sure), {
    raw: { width: WIDTH, height: HEIGHT, channels: 1 },
  })
    .resize({ ...MASK_FRAME, fit: "fill", kernel: "linear" })
    .toColourspace("b-w")
    .raw()
    .toBuffer();
  const { width, height } = MASK_FRAME;
  const shape = dropEdgeCrumbs(
    await subjectShape({ score: 1, mask: framed }, null, width, height),
    width,
    height,
  );
  return new Uint8Array(
    await sharp(Buffer.from(shape), { raw: { ...MASK_FRAME, channels: 1 } })
      .extract({ left, top, ...size })
      .toColourspace("b-w")
      .raw()
      .toBuffer(),
  );
}

export type CardCorrector = {
  correct(
    card: Buffer,
    subject: Uint8Array,
    window: PixelBox,
  ): Promise<Uint8Array>;
  close(): Promise<void>;
};

export async function openCardCorrector(): Promise<CardCorrector> {
  const model = SUBJECT_MODEL.corrector;
  const file = await ensureModelFile(
    path.join(modelsDir(), model.version),
    model,
  );
  const session = await runServerOrtExclusive(() => openSession(file));
  return {
    correct: (card, subject, window) =>
      correctSubject(session, card, subject, window),
    close: () => runServerOrtExclusive(() => session.release()),
  };
}
