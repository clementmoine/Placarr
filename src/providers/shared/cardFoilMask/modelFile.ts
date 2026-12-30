/** Fichiers des modèles de détourage : téléchargés une fois, vérifiés, ouverts. */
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

import type { InferenceSession } from "onnxruntime-node";

import { httpGet } from "@/lib/http/httpClient";

export type ModelFile = { file: string; bytes: number; sha256: string };

async function sha256Of(file: string): Promise<string> {
  const hash = createHash("sha256");
  await pipeline(createReadStream(file), hash);
  return hash.digest("hex");
}

/** Fichier du modèle, téléchargé une fois et vérifié avant d'être gardé. */
export async function ensureModelFile(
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

export async function openSession(file: string): Promise<InferenceSession> {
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
