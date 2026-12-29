import { createHash } from "node:crypto";

import { describe, expect, it } from "vitest";

import {
  findNeuronContainer,
  parseNeuronContainer,
} from "@/providers/yugioh/sources/neuron/secrets";

const MAGIC = Buffer.from([0x4e, 0x45, 0x53, 0x43, 0x01]);

/** Fabrique un conteneur NESC comme l'app, à partir de valeurs factices. */
function buildContainer(values: Record<string, string>, mask: Buffer): Buffer {
  const payload = Buffer.from(
    Object.entries(values)
      .map(([k, v]) => `${k}=${v}`)
      .join("\n"),
    "utf8",
  );
  const body = Buffer.alloc(payload.length);
  for (let i = 0; i < payload.length; i += 1) {
    body[i] = payload[i] ^ mask[i % 16];
  }
  const head = Buffer.concat([MAGIC, mask, body]);
  return Buffer.concat([head, createHash("sha256").update(head).digest()]);
}

// Valeurs factices : la vraie clé Konami n'est jamais dans le dépôt.
const MASK = Buffer.from("0123456789abcdef", "latin1");
const VALUES = {
  NEURON_ENC_KEY: "K".repeat(32),
  NEURON_ENC_IV: "I".repeat(16),
  NEURON_ENC_HASH_SALT: "S".repeat(64),
  NEURON_LOC_IV_SALT: "Neuron_Localization_IV_test",
};

describe("secrets Neuron", () => {
  it("démasque la charge et vérifie l'intégrité", () => {
    const secrets = parseNeuronContainer(buildContainer(VALUES, MASK));
    expect(secrets.encKey).toBe(VALUES.NEURON_ENC_KEY);
    expect(secrets.encIv).toBe(VALUES.NEURON_ENC_IV);
    expect(secrets.hashSalt).toBe(VALUES.NEURON_ENC_HASH_SALT);
    expect(secrets.all.NEURON_LOC_IV_SALT).toBe(VALUES.NEURON_LOC_IV_SALT);
    expect(secrets.integrityOk).toBe(true);
  });

  it("signale une empreinte d'intégrité cassée", () => {
    const container = buildContainer(VALUES, MASK);
    container[container.length - 1] ^= 0xff;
    expect(parseNeuronContainer(container).integrityOk).toBe(false);
  });

  it("refuse un blob sans le magic NESC", () => {
    expect(() => parseNeuronContainer(Buffer.alloc(80))).toThrow(/NESC/);
  });

  it("localise le conteneur préfixé par sa longueur dans un asset", () => {
    const container = buildContainer(VALUES, MASK);
    const prefix = Buffer.alloc(4);
    prefix.writeUInt32LE(container.length, 0);
    const asset = Buffer.concat([
      Buffer.from("en-tête unity"),
      prefix,
      container,
      Buffer.from("octets suivants"),
    ]);
    const found = findNeuronContainer(asset);
    expect(found).not.toBeNull();
    expect(parseNeuronContainer(found as Buffer).encKey).toBe(
      VALUES.NEURON_ENC_KEY,
    );
  });

  it("rend null quand aucun conteneur n'est présent", () => {
    expect(findNeuronContainer(Buffer.from("rien ici"))).toBeNull();
  });
});
