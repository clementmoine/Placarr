/**
 * Secrets de chiffrement de l'app Konami Neuron (`jp.konami.YugiohOcgSupports`),
 * lus depuis l'APK seul — aucune exécution de l'app.
 *
 * Les secrets vivent dans un blob « NESC » rangé tel quel dans un asset Unity
 * (`assets/bin/Data/<hash>`). Format reversé au runtime (Frida + API `il2cpp`,
 * voir `docs/backlog/2026-12-27-app-yugioh.md`, section « Neuron DÉCHIFFRÉ ») :
 *
 *   NESC(4) + version(1=0x01) + masque(16) + charge masquée(N) + SHA-256(32)
 *   charge[i] = octet_masqué[i] XOR masque[i % 16]  →  texte "LABEL=VALEUR"
 *   SHA-256   = empreinte des (len − 32) premiers octets (intégrité)
 *
 * La clé ne change qu'avec la version de l'app ; une nouvelle version se suit
 * par le `downloadList` (voir `archives.ts`).
 */
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

import { extractApkUnityData } from "@/lib/unity/apkAssets";

/** « NESC » suivi de la version de format (1). */
const MAGIC = Buffer.from([0x4e, 0x45, 0x53, 0x43, 0x01]);
const MASK_LENGTH = 16;
const HASH_LENGTH = 32;

export type NeuronSecrets = {
  /** Clé AES-256 des images et de la base (octets UTF-8 de la chaîne). */
  encKey: string;
  /** IV AES, 16 octets UTF-8. */
  encIv: string;
  /** Clé HMAC-SHA256 du nom de fichier brouillé. */
  hashSalt: string;
  /** Toutes les paires `LABEL=VALEUR` du conteneur, telles quelles. */
  all: Readonly<Record<string, string>>;
  /** L'empreinte d'intégrité du conteneur est cohérente. */
  integrityOk: boolean;
};

/** Démasque un conteneur NESC et en tire les secrets. Lève si le magic manque. */
export function parseNeuronContainer(blob: Buffer): NeuronSecrets {
  if (
    blob.length < MAGIC.length + MASK_LENGTH + HASH_LENGTH ||
    !blob.subarray(0, MAGIC.length).equals(MAGIC)
  ) {
    throw new Error("conteneur NESC invalide");
  }
  const mask = blob.subarray(MAGIC.length, MAGIC.length + MASK_LENGTH);
  const body = blob.subarray(
    MAGIC.length + MASK_LENGTH,
    blob.length - HASH_LENGTH,
  );
  const payload = Buffer.alloc(body.length);
  for (let i = 0; i < body.length; i += 1) {
    payload[i] = body[i] ^ mask[i % MASK_LENGTH];
  }
  const integrityOk = createHash("sha256")
    .update(blob.subarray(0, blob.length - HASH_LENGTH))
    .digest()
    .equals(blob.subarray(blob.length - HASH_LENGTH));

  const all: Record<string, string> = {};
  for (const line of payload.toString("utf8").split("\n")) {
    const eq = line.indexOf("=");
    if (eq > 0) all[line.slice(0, eq)] = line.slice(eq + 1);
  }
  const encKey = all.NEURON_ENC_KEY;
  const encIv = all.NEURON_ENC_IV;
  const hashSalt = all.NEURON_ENC_HASH_SALT;
  if (!encKey || !encIv || !hashSalt) {
    throw new Error("secrets Neuron incomplets");
  }
  return { encKey, encIv, hashSalt, all, integrityOk };
}

/**
 * Localise le conteneur NESC dans un buffer d'asset. Unity sérialise un
 * `byte[]` en le préfixant de sa longueur (int32 petit-boutiste), juste avant
 * les octets ; on s'en sert pour délimiter le blob.
 */
export function findNeuronContainer(buf: Buffer): Buffer | null {
  let i = buf.indexOf(MAGIC);
  while (i >= 0) {
    if (i >= 4) {
      const n = buf.readUInt32LE(i - 4);
      if (
        n >= 64 &&
        n <= 65536 &&
        i + n <= buf.length &&
        buf.subarray(i, i + MAGIC.length).equals(MAGIC)
      ) {
        return buf.subarray(i, i + n);
      }
    }
    i = buf.indexOf(MAGIC, i + 1);
  }
  return null;
}

/**
 * Extrait les secrets de l'APK Neuron : décompresse `assets/bin/Data/*` dans un
 * dossier temporaire et cherche le conteneur NESC dans chaque asset.
 */
export function extractNeuronSecretsFromApk(apkPath: string): NeuronSecrets {
  const data = extractApkUnityData(apkPath);
  try {
    for (const name of readdirSync(data.dataDir)) {
      const blob = findNeuronContainer(
        readFileSync(path.join(data.dataDir, name)),
      );
      if (blob) return parseNeuronContainer(blob);
    }
  } finally {
    data.cleanup();
  }
  throw new Error(`conteneur NESC introuvable dans ${apkPath}`);
}
