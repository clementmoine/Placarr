/**
 * Second avis sur le sujet : un petit modèle entraîné sur les silhouettes
 * officielles de plusieurs jeux. Il connaît les cartes, pas les mots.
 */
import type { InferenceSession } from "onnxruntime-node";
import sharp from "sharp";

import { runServerOrtExclusive } from "@/lib/server/ortExclusive";

/** Côté de l'image que le modèle regarde. */
const SIDE = 640;
/**
 * Poids de la réponse au mot, face à la probabilité lue sur la carte : elle
 * tranche entre 0,25 et 0,75, là où le modèle hésite.
 */
const WORD_WEIGHT = 0.25;

/** Même image vue dans un miroir : ce que le modèle lit des deux côtés est plus sûr. */
function mirrored(input: Float32Array): Float32Array {
  const out = new Float32Array(input.length);
  for (let i = 0; i < input.length; i += 1) {
    const x = i % SIDE;
    out[i] = input[i - x + SIDE - 1 - x]!;
  }
  return out;
}

/** 0 à 255 : la probabilité que chaque point soit sur le sujet. */
export async function readCard(
  session: InferenceSession,
  rgb: Buffer,
  width: number,
  height: number,
): Promise<Uint8Array> {
  const { Tensor } = await import("onnxruntime-node");
  const pixels = await sharp(rgb, { raw: { width, height, channels: 3 } })
    .resize(SIDE, SIDE, { fit: "fill", kernel: "linear" })
    .raw()
    .toBuffer();
  const area = SIDE * SIDE;
  const input = new Float32Array(3 * area);
  for (let i = 0; i < area; i += 1) {
    for (let c = 0; c < 3; c += 1) {
      input[c * area + i] = pixels[3 * i + c]! / 255;
    }
  }
  const read = async (image: Float32Array) => {
    const { subject } = await runServerOrtExclusive(() =>
      session.run({ image: new Tensor("float32", image, [1, 3, SIDE, SIDE]) }),
    );
    return subject!.data as Float32Array;
  };
  const front = await read(input);
  const back = mirrored(await read(mirrored(input)));
  return sharp(
    Buffer.from(Uint8Array.from(front, (p, i) => 127.5 * (p + back[i]!))),
    { raw: { width: SIDE, height: SIDE, channels: 1 } },
  )
    .resize(width, height, { fit: "fill", kernel: "linear" })
    .toColourspace("b-w")
    .raw()
    .toBuffer();
}

/** Les deux avis ensemble, de 0 à 255. */
export function agree(
  read: ArrayLike<number>,
  asked: ArrayLike<number>,
): Uint8Array {
  const lean = 255 * WORD_WEIGHT;
  return Uint8Array.from(read, (value, i) =>
    Math.min(255, Math.max(0, value + (asked[i]! >= 128 ? lean : -lean))),
  );
}
