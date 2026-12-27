import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { MASK_FRAME } from "@/providers/shared/cardFoilMask/foilMask";

import { runMaskLab } from "./maskLab";

const { width, height } = MASK_FRAME;
const window = [100, 100, 300, 200] as const;
const dir = mkdtempSync(path.join(os.tmpdir(), "mask-lab-"));
const face = path.join(dir, "art.webp");
const official = path.join(dir, "mask.png");

/** Sujet : la moitié du milieu de l'illustration. */
const cut = vi.fn(async (_rgb: Buffer, w: number, h: number) =>
  Uint8Array.from({ length: w * h }, (_, i) =>
    Math.abs((i % w) - w / 2 + 0.5) < w / 4 ? 255 : 0,
  ),
);
const open = vi.fn(async () => ({ cut, close: async () => {} }));

beforeAll(async () => {
  const flat = (background: string) =>
    sharp({ create: { width, height, channels: 3, background } });
  await flat("#888").webp().toFile(face);
  // Masque existant : tout brille, il contredit donc la moitié mate.
  await flat("#fff").png().toFile(official);
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("runMaskLab", () => {
  it("rend le masque et son accord avec les existants, sans refaire le détourage", async () => {
    const result = await runMaskLab({
      face,
      layout: { window },
      existing: [official, null],
      open,
    });
    expect(result.mask).toMatch(/^data:image\/webp;base64,/);
    expect(result.clear).toBe(true);
    expect(result.agreement).toEqual([0.5, null]);

    const inverse = await runMaskLab({
      face,
      layout: { window, zone: "subject" },
      existing: [],
      open,
    });
    expect(inverse.mask).not.toBe(result.mask);
    expect(cut).toHaveBeenCalledTimes(1);
  });

  it("n'ouvre pas le modèle quand la mise en page suffit", async () => {
    open.mockClear();
    await runMaskLab({
      face,
      layout: { window, zone: "body" },
      existing: [],
      open,
    });
    expect(open).not.toHaveBeenCalled();
  });
});
