import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { ensureCssStencilAlpha } from "./extractShadersBundle";

// sharp caches decoded files by path: the rewritten plate must be re-read.
sharp.cache(false);

async function writeRgb(dest: string, pixels: number[][]): Promise<void> {
  const raw = Buffer.from(pixels.flat());
  await sharp(raw, { raw: { width: pixels.length, height: 1, channels: 3 } })
    .webp({ lossless: true })
    .toFile(dest);
}

async function alphas(dest: string): Promise<number[]> {
  const { data, info } = await sharp(dest)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const out: number[] = [];
  for (let i = 3; i < data.length; i += info.channels) out.push(data[i]!);
  return out;
}

describe("ensureCssStencilAlpha", () => {
  it("carves the CastAndCure star plate's R and G stars into alpha", async () => {
    // Live ships the CC stars as RGB on black (red stars + green stars, one
    // per frag sample). CSS `mask-mode: alpha` needs the shape in alpha.
    const dir = mkdtempSync(path.join(os.tmpdir(), "poke-stencil-"));
    const plate = path.join(dir, "TEX_SouthernCross.webp");
    await writeRgb(plate, [
      [0, 0, 0],
      [255, 0, 0],
      [0, 255, 0],
    ]);

    expect(await ensureCssStencilAlpha(dir)).toEqual(["TEX_SouthernCross"]);
    expect(await alphas(plate)).toEqual([0, 255, 255]);

    // Already carved → left alone (runs on every Sync, even when the
    // shaders dump is fresh and the bundle is not re-read).
    expect(await ensureCssStencilAlpha(dir)).toEqual([]);
  });

  it("does nothing when the plate is not on disk", async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "poke-stencil-none-"));
    expect(await ensureCssStencilAlpha(dir)).toEqual([]);
  });
});
