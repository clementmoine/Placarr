/**
 * Déchiffrement d'un membre d'archive Neuron. Chaque membre du ZIP est le texte
 * chiffré AES-256-CBC (clé + IV de `secrets.ts`) d'un conteneur :
 *
 *   en-tête(27) + charge + octet 0x0B + remplissage à zéro
 *   l'octet 17 vaut 0x0F ; la longueur de la charge est à l'offset 22 (LE32)
 *   la charge est l'image (PNG ou WebP) ou la base SQLite.
 *
 * Le nom brouillé d'un membre est `HMAC-SHA256(selHMAC, "<cid>_<dessin>.png")`
 * en hexadécimal majuscule. Format reversé au runtime (voir `secrets.ts`).
 */
import { createDecipheriv, createHmac } from "node:crypto";

import type { NeuronSecrets } from "./secrets";

const CONTAINER_HEADER = 27;
const LENGTH_OFFSET = 22;
/** L'octet 17 du clair est une constante du conteneur : garde-fou clé/IV. */
const HEADER_MARKER = 0x0f;

/** Nom brouillé du fichier d'un dessin dans l'archive. */
export function neuronScrambledName(
  hashSalt: string,
  cid: number | string,
  art: number | string,
): string {
  return createHmac("sha256", Buffer.from(hashSalt, "utf8"))
    .update(`${cid}_${art}.png`)
    .digest("hex")
    .toUpperCase();
}

/** Retire l'enveloppe de conteneur du clair AES et rend la charge utile. */
export function unwrapNeuronPayload(plain: Buffer): Buffer {
  if (plain.length < CONTAINER_HEADER + 4 || plain[17] !== HEADER_MARKER) {
    throw new Error("conteneur Neuron inattendu (clé ou IV faux ?)");
  }
  const length = plain.readUInt32LE(LENGTH_OFFSET);
  const end = CONTAINER_HEADER + length;
  if (length <= 0 || end > plain.length) {
    throw new Error("longueur de charge Neuron hors limites");
  }
  return plain.subarray(CONTAINER_HEADER, end);
}

/** Déchiffre un membre d'archive (texte chiffré) → charge en clair (image ou SQLite). */
export function decryptNeuronEntry(
  secrets: Pick<NeuronSecrets, "encKey" | "encIv">,
  ciphertext: Buffer,
): Buffer {
  if (ciphertext.length === 0 || ciphertext.length % 16 !== 0) {
    throw new Error("texte chiffré Neuron de taille invalide");
  }
  const decipher = createDecipheriv(
    "aes-256-cbc",
    Buffer.from(secrets.encKey, "utf8"),
    Buffer.from(secrets.encIv, "utf8"),
  );
  decipher.setAutoPadding(false);
  const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return unwrapNeuronPayload(plain);
}
