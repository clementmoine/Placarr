import { createCipheriv, createHmac } from "node:crypto";

import { describe, expect, it } from "vitest";

import {
  decryptNeuronEntry,
  neuronScrambledName,
  unwrapNeuronPayload,
} from "@/providers/yugioh/sources/neuron/decrypt";

// Secrets factices, jamais les vrais : clé 32 o, IV 16 o.
const KEY = "K".repeat(32);
const IV = "I".repeat(16);

/** Enveloppe une charge comme l'app : en-tête 27 o (octet 17 = 0x0F, longueur en LE32 à 22). */
function wrap(payload: Buffer): Buffer {
  const header = Buffer.alloc(27);
  header[17] = 0x0f;
  header.writeUInt32LE(payload.length, 22);
  const body = Buffer.concat([header, payload, Buffer.from([0x0b])]);
  const pad = (16 - (body.length % 16)) % 16;
  return Buffer.concat([body, Buffer.alloc(pad)]);
}

function encrypt(plain: Buffer): Buffer {
  const cipher = createCipheriv(
    "aes-256-cbc",
    Buffer.from(KEY, "utf8"),
    Buffer.from(IV, "utf8"),
  );
  cipher.setAutoPadding(false);
  return Buffer.concat([cipher.update(plain), cipher.final()]);
}

describe("déchiffrement Neuron", () => {
  it("déchiffre un membre et retire le conteneur", () => {
    const payload = Buffer.from("\x89PNG\r\n\x1a\n image factice", "latin1");
    const ciphertext = encrypt(wrap(payload));
    expect(decryptNeuronEntry({ encKey: KEY, encIv: IV }, ciphertext)).toEqual(
      payload,
    );
  });

  it("rejette un texte chiffré mal aligné", () => {
    expect(() =>
      decryptNeuronEntry({ encKey: KEY, encIv: IV }, Buffer.alloc(30)),
    ).toThrow(/taille invalide/);
  });

  it("signale une clé fausse par le garde-fou du conteneur", () => {
    const ciphertext = encrypt(wrap(Buffer.from("x")));
    expect(() =>
      decryptNeuronEntry({ encKey: "X".repeat(32), encIv: IV }, ciphertext),
    ).toThrow(/conteneur Neuron inattendu/);
  });

  it("démasque la charge à la bonne longueur", () => {
    const payload = Buffer.from("charge utile");
    expect(unwrapNeuronPayload(wrap(payload))).toEqual(payload);
  });

  it("calcule le nom brouillé en HMAC-SHA256 hexa majuscule", () => {
    const salt = "sel-factice";
    const expected = createHmac("sha256", Buffer.from(salt, "utf8"))
      .update("4041_1.png")
      .digest("hex")
      .toUpperCase();
    expect(neuronScrambledName(salt, 4041, 1)).toBe(expected);
    expect(neuronScrambledName(salt, 4041, 1)).toMatch(/^[0-9A-F]{64}$/);
  });
});
