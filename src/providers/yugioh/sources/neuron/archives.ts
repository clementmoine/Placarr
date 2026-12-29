/**
 * Accès aux archives Neuron déjà sur le disque (`data/yugioh/staging/app-neuron/
 * archives/`). Chaque archive est un ZIP de membres chiffrés :
 *
 *   `<region>_high_<version>.zip`    — images des dessins (PNG/WebP), une par
 *                                      membre, nom = HMAC-SHA256 (voir `decrypt`)
 *   `<region>_android_<version>.zip` — dont la base de cartes SQLite, sous un
 *                                      nom de membre constant
 *
 * region = `tcg` (anglais) ou `ocg` (japonais). Le téléchargement par
 * `downloadList` et le suivi de version sont câblés à l'étape d'extraction ;
 * ici on lit et on déchiffre ce qui est présent.
 */
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import {
  extractZipEntryToFile,
  zipEntryNames,
} from "@/providers/shared/zipArchive";

import { decryptNeuronEntry, neuronScrambledName } from "./decrypt";
import type { NeuronSecrets } from "./secrets";

export type NeuronRegion = "tcg" | "ocg";

/**
 * Nom de membre constant de la base SQLite dans `*_android.zip` (identique pour
 * les deux régions ; pas calculé par HMAC, c'est une chaîne en dur de l'app).
 */
export const NEURON_DB_ENTRY =
  "05E47DF6E20B232F8665AED3D69564FBB0F291FCA9995A064507C32B5642AFAC";

async function readZipEntryBytes(
  zipFile: string,
  entry: string,
  label: string,
): Promise<Buffer | null> {
  const names = await zipEntryNames(zipFile, label);
  if (!names.includes(entry)) return null;
  const tmp = mkdtempSync(path.join(tmpdir(), "placarr-neuron-"));
  try {
    const target = path.join(tmp, "entry.bin");
    await extractZipEntryToFile(zipFile, entry, target, label);
    return readFileSync(target);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/**
 * Charge d'un dessin (image PNG/WebP en clair), ou `null` si le membre n'est pas
 * dans l'archive. `highZip` est l'archive `<region>_high_*.zip`.
 */
export async function readNeuronImage(
  secrets: NeuronSecrets,
  highZip: string,
  cid: number | string,
  art: number | string,
): Promise<Buffer | null> {
  const entry = neuronScrambledName(secrets.hashSalt, cid, art);
  const ciphertext = await readZipEntryBytes(highZip, entry, "neuron-high");
  return ciphertext ? decryptNeuronEntry(secrets, ciphertext) : null;
}

/**
 * Déchiffre la base de cartes SQLite depuis `<region>_android_*.zip` et rend ses
 * octets en clair (commence par `SQLite format 3`), ou `null` si absente.
 */
export async function readNeuronDatabase(
  secrets: NeuronSecrets,
  androidZip: string,
): Promise<Buffer | null> {
  const ciphertext = await readZipEntryBytes(
    androidZip,
    NEURON_DB_ENTRY,
    "neuron-android",
  );
  return ciphertext ? decryptNeuronEntry(secrets, ciphertext) : null;
}
