import { describe, expect, it } from "vitest";

import { imageExtFromBytes } from "./imageBytes";

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const WEBP = Buffer.concat([
  Buffer.from("RIFF"),
  Buffer.alloc(4),
  Buffer.from("WEBP"),
]);
const GIF = Buffer.from("GIF89a\0\0");

describe("imageExtFromBytes", () => {
  it("reconnaît JPEG, PNG et WebP à leurs premiers octets", () => {
    expect(imageExtFromBytes(JPEG)).toBe(".jpg");
    expect(imageExtFromBytes(PNG)).toBe(".png");
    expect(imageExtFromBytes(WEBP)).toBe(".webp");
  });

  it("ne prend un GIF que si l'appelant l'accepte", () => {
    expect(imageExtFromBytes(GIF)).toBeNull();
    expect(imageExtFromBytes(GIF, { gif: true })).toBe(".gif");
  });

  it("rend null pour autre chose qu'une image", () => {
    expect(imageExtFromBytes(Buffer.from("<html>"))).toBeNull();
    expect(imageExtFromBytes(Buffer.alloc(0))).toBeNull();
  });
});
