/**
 * Détourage du sujet d'une illustration par le modèle de `subjectModel.json` :
 * on lui demande un mot (personnage ou objet), il montre ce qui y répond. Une dizaine de secondes par
 * carte sur la puce graphique : l'appelant garde ses résultats.
 */
import { createHash } from "node:crypto";
import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  renameSync,
  rmSync,
  statSync,
} from "node:fs";
import path from "node:path";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

import type { InferenceSession, Tensor as OrtTensor } from "onnxruntime-node";
import sharp from "sharp";

import { httpGet } from "@/lib/http/httpClient";
import { modelsDir } from "@/lib/runtimeData";
import { runServerOrtExclusive } from "@/lib/server/ortExclusive";

import type { MaskLayout } from "./foilMask";
import SUBJECT_MODEL from "./subjectModel.json";
import { subjectShape, SURE_SCORE, type WordMask } from "./subjectShape";

export { SUBJECT_MODEL };

/** Côté de l'image que le modèle regarde, et des masques qu'il rend. */
const SIDE = 1008;
const MASK_SIDE = 288;
/** Un mot est décrit par 32 jetons de 256 valeurs ; trois seulement servent. */
const TOKENS = 32;
const TOKEN_SIZE = 256;

type ModelFile = { file: string; bytes: number; sha256: string };

async function sha256Of(file: string): Promise<string> {
  const hash = createHash("sha256");
  await pipeline(createReadStream(file), hash);
  return hash.digest("hex");
}

/** Fichier du modèle, téléchargé une fois et vérifié avant d'être gardé. */
async function ensureFile(
  dir: string,
  { file: url, bytes, sha256 }: ModelFile,
  signal?: AbortSignal,
): Promise<string> {
  const file = path.join(dir, path.basename(url));
  if (existsSync(file) && statSync(file).size === bytes) return file;
  const partial = `${file}.partial`;
  mkdirSync(dir, { recursive: true });
  const { data } = await httpGet<Readable>(url, {
    responseType: "stream",
    timeout: 120_000,
    signal,
  });
  await pipeline(data, createWriteStream(partial), { signal });
  if ((await sha256Of(partial)) !== sha256) {
    rmSync(partial, { force: true });
    throw new Error(`empreinte inattendue pour ${path.basename(url)}`);
  }
  renameSync(partial, file);
  return file;
}

export type SubjectCutter = {
  /** 255 sur le sujet, à la taille de l'image reçue (RVB brut). */
  cut(
    rgb: Buffer,
    width: number,
    height: number,
    depicts?: MaskLayout["depicts"],
  ): Promise<Uint8Array>;
  close(): Promise<void>;
};

async function openSession(file: string): Promise<InferenceSession> {
  const { InferenceSession } = await import("onnxruntime-node");
  try {
    return await InferenceSession.create(file, {
      executionProviders: ["webgpu", "cpu"],
      intraOpNumThreads: 2,
      logSeverityLevel: 3,
    });
  } catch {
    // Pas de puce graphique, dans un conteneur par exemple.
    return InferenceSession.create(file, {
      intraOpNumThreads: 4,
      enableCpuMemArena: false,
    });
  }
}

const sigmoid = (value: number) => 1 / (1 + Math.exp(-value));

/** Ce qui répond au mot : tout ce dont le modèle est sûr, sinon le meilleur. */
async function wordMask(
  found: Record<string, OrtTensor>,
  width: number,
  height: number,
): Promise<WordMask> {
  const present = sigmoid((found.presence_logits!.data as Float32Array)[0]!);
  const scores = Array.from(
    found.pred_logits!.data as Float32Array,
    (logit) => sigmoid(logit) * present,
  );
  const score = Math.max(...scores);
  const area = MASK_SIDE * MASK_SIDE;
  const logits = found.pred_masks!.data as Float32Array;
  const best = new Float32Array(area).fill(-Infinity);
  scores.forEach((value, query) => {
    if (value < SURE_SCORE && value !== score) return;
    for (let i = 0; i < area; i += 1) {
      best[i] = Math.max(best[i]!, logits[query * area + i]!);
    }
  });
  const mask = await sharp(
    Buffer.from(Uint8Array.from(best, (logit) => 255 * sigmoid(logit))),
    { raw: { width: MASK_SIDE, height: MASK_SIDE, channels: 1 } },
  )
    .resize(width, height, { fit: "fill", kernel: "cubic" })
    .toColourspace("b-w")
    .raw()
    .toBuffer();
  return { score, mask };
}

/** `dir` : fichiers du modèle déjà présents ailleurs, pour un essai hors Sync. */
export async function openSubjectCutter(
  opts: { dir?: string; signal?: AbortSignal } = {},
): Promise<SubjectCutter> {
  const dir = opts.dir ?? path.join(modelsDir(), SUBJECT_MODEL.version);
  const visionFile = await ensureFile(dir, SUBJECT_MODEL.vision, opts.signal);
  const detectorFile = await ensureFile(
    dir,
    SUBJECT_MODEL.detector,
    opts.signal,
  );
  const { Tensor } = await import("onnxruntime-node");
  const vision = await runServerOrtExclusive(() => openSession(visionFile));
  const detector = await runServerOrtExclusive(() => openSession(detectorFile));

  const wordInput = ({ features }: { features: string }) => {
    const bytes = Uint8Array.from(Buffer.from(features, "base64"));
    const known = new Float32Array(bytes.buffer);
    const values = new Float32Array(TOKENS * TOKEN_SIZE);
    values.set(known);
    const used = known.length / TOKEN_SIZE;
    return {
      text_features: new Tensor("float32", values, [1, TOKENS, TOKEN_SIZE]),
      text_mask: new Tensor(
        "int64",
        BigInt64Array.from({ length: TOKENS }, (_, i) => (i < used ? 1n : 0n)),
        [1, TOKENS],
      ),
    };
  };
  const words = {
    subject: wordInput(SUBJECT_MODEL.words.subject),
    held: wordInput(SUBJECT_MODEL.words.held),
    object: wordInput(SUBJECT_MODEL.words.object),
  };

  return {
    async cut(rgb, width, height, depicts) {
      const pixels = await sharp(rgb, { raw: { width, height, channels: 3 } })
        .resize(SIDE, SIDE, { fit: "fill", kernel: "linear" })
        .raw()
        .toBuffer();
      const area = SIDE * SIDE;
      const input = new Float32Array(3 * area);
      for (let i = 0; i < area; i += 1) {
        for (let c = 0; c < 3; c += 1) {
          input[c * area + i] = pixels[3 * i + c]! / 127.5 - 1;
        }
      }
      const seen = await runServerOrtExclusive(() =>
        vision.run({
          pixel_values: new Tensor("float32", input, [1, 3, SIDE, SIDE]),
        }),
      );
      const ask = async (word: keyof typeof words) =>
        wordMask(
          await runServerOrtExclusive(() =>
            detector.run({ ...seen, ...words[word] }),
          ),
          width,
          height,
        );
      return subjectShape(
        await ask(depicts ?? "subject"),
        depicts ? null : await ask("held"),
        width,
        height,
      );
    },
    close: () =>
      runServerOrtExclusive(async () => {
        await vision.release();
        await detector.release();
      }),
  };
}
