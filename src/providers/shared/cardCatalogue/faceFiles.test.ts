import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { writeHostArt } from "./faceFiles";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const GIF = Buffer.from("GIF89a\0\0");

let dir = "";
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "face-files-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("writeHostArt", () => {
  it("écrit art.<hôte>.<ext> et retire l'ancienne face du même hôte", () => {
    const card = path.join(dir, "card");
    mkdirSync(card);
    writeFileSync(path.join(card, "art.suruga.jpg"), "old");
    writeFileSync(path.join(card, "art.other.jpg"), "keep");
    expect(writeHostArt(card, "suruga", PNG)).toBe("art.suruga.png");
    expect(readdirSync(card).sort()).toEqual([
      "art.other.jpg",
      "art.suruga.png",
    ]);
  });

  it("garde .bin pour des octets inconnus, et le GIF seulement s'il est accepté", () => {
    const card = path.join(dir, "card");
    expect(writeHostArt(card, "h", GIF)).toBe("art.h.bin");
    expect(writeHostArt(card, "h", GIF, { gif: true })).toBe("art.h.gif");
  });
});
