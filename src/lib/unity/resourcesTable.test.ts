import { describe, expect, it } from "vitest";

import { padSerializedFile, parseResourceContainer } from "./resourcesTable";

function container(rows: [string, number, bigint][]): Buffer {
  const parts: Buffer[] = [Buffer.alloc(4)];
  parts[0]!.writeInt32LE(rows.length);
  for (const [name, file, pathId] of rows) {
    const text = Buffer.from(name);
    const head = Buffer.alloc(4);
    head.writeInt32LE(text.length);
    const pad = Buffer.alloc((4 - (text.length % 4)) % 4);
    const pointer = Buffer.alloc(12);
    pointer.writeInt32LE(file);
    pointer.writeBigInt64LE(pathId, 4);
    parts.push(head, text, pad, pointer);
  }
  return Buffer.concat(parts);
}

describe("parseResourceContainer", () => {
  it("suit chaque chemin jusqu'à son fichier, quelle que soit sa longueur", () => {
    const raw = container([
      ["images/cards/op05-097", 2, 1n],
      ["images_en/cards/st1-001", 1, -7n],
      // Rang 0 : dans `globalgamemanagers` lui-même, jamais une image.
      ["interne", 0, 3n],
    ]);
    expect(parseResourceContainer(raw, ["aaa", "bbb"])).toEqual([
      { path: "images/cards/op05-097", file: "bbb", pathId: "1" },
      { path: "images_en/cards/st1-001", file: "aaa", pathId: "-7" },
    ]);
  });
});

describe("padSerializedFile", () => {
  it("complète un petit fichier et corrige la taille de son en-tête", () => {
    const small = Buffer.alloc(2_000, 7);
    const padded = padSerializedFile(small);
    expect(padded.byteLength).toBe(8_192);
    expect(padded.readBigInt64BE(24)).toBe(8_192n);
    expect(padded.subarray(32, 2_000)).toEqual(small.subarray(32));
    const large = Buffer.alloc(9_000);
    expect(padSerializedFile(large)).toBe(large);
  });
});
