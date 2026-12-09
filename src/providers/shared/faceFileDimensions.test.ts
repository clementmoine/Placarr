import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterAll, describe, expect, it } from "vitest";

import { probeFaceFileDimensionsSync } from "./faceFileDimensions";

const dir = mkdtempSync(path.join(os.tmpdir(), "face-dims-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function pngHeader(width: number, height: number): Buffer {
  const buf = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf);
  buf.writeUInt32BE(13, 8);
  buf.write("IHDR", 12, "ascii");
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return buf;
}

/** JPEG dont le SOF0 arrive après `appBytes` octets de segments APP1. */
function jpegWithLargeExif(width: number, height: number, appBytes: number) {
  const parts: Buffer[] = [Buffer.from([0xff, 0xd8])];
  let left = appBytes;
  while (left > 0) {
    const payload = Math.min(left, 65_000);
    const seg = Buffer.alloc(4 + payload);
    seg[0] = 0xff;
    seg[1] = 0xe1;
    seg.writeUInt16BE(payload + 2, 2);
    parts.push(seg);
    left -= payload;
  }
  const sof = Buffer.alloc(19);
  sof[0] = 0xff;
  sof[1] = 0xc0;
  sof.writeUInt16BE(17, 2);
  sof[4] = 8;
  sof.writeUInt16BE(height, 5);
  sof.writeUInt16BE(width, 7);
  parts.push(sof, Buffer.from([0xff, 0xd9]));
  return Buffer.concat(parts);
}

describe("probeFaceFileDimensionsSync", () => {
  it("lit les dimensions d'un PNG", () => {
    const file = path.join(dir, "a.png");
    writeFileSync(
      file,
      Buffer.concat([pngHeader(734, 1024), Buffer.alloc(200_000)]),
    );
    expect(probeFaceFileDimensionsSync(file)).toEqual({
      width: 734,
      height: 1024,
    });
  });

  it("trouve le SOF d'un JPEG placé loin derrière de gros métadonnées", () => {
    const file = path.join(dir, "b.jpg");
    writeFileSync(file, jpegWithLargeExif(600, 825, 200_000));
    expect(probeFaceFileDimensionsSync(file)).toEqual({
      width: 600,
      height: 825,
    });
  });

  it("rend null pour un fichier absent ou illisible", () => {
    expect(
      probeFaceFileDimensionsSync(path.join(dir, "absent.png")),
    ).toBeNull();
    const file = path.join(dir, "c.bin");
    writeFileSync(file, Buffer.alloc(100));
    expect(probeFaceFileDimensionsSync(file)).toBeNull();
  });
});
