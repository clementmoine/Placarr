import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { MASK_FRAME } from "@/providers/shared/cardFoilMask/foilMask";

import { measureMaskLayout, runMaskLab } from "./maskLab";

const { width, height } = MASK_FRAME;
const window = [100, 100, 300, 200] as const;
const dir = mkdtempSync(path.join(os.tmpdir(), "mask-lab-"));
const face = path.join(dir, "art.webp");
const official = path.join(dir, "mask.png");

/** Sujet : la moitié du milieu de l'illustration. */
const cut = vi.fn(
  async (_rgb: Buffer, w: number, h: number, _depicts?: string) =>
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

  it("demande un objet quand la mise en page en montre un", async () => {
    cut.mockClear();
    const layout = { window, depicts: "object" } as const;
    await runMaskLab({ face, layout, existing: [], open });
    expect(cut).toHaveBeenCalledTimes(1);
    expect(cut.mock.lastCall?.[3]).toBe("object");
  });

  it("fait relire le détourage sur la carte entière, à la demande", async () => {
    cut.mockClear();
    const correct = vi.fn(async (_card: Buffer, subject: Uint8Array) =>
      subject.map((value) => 255 - value),
    );
    const openCorrector = vi.fn(async () => ({
      correct,
      close: async () => {},
    }));
    const lab = (corrected: boolean, depicts?: "object") =>
      runMaskLab({
        face,
        layout: { window, depicts },
        existing: [],
        corrected,
        open,
        openCorrector,
      });
    const first = await lab(false);
    expect(openCorrector).not.toHaveBeenCalled();
    const second = await lab(true);
    expect(second.mask).not.toBe(first.mask);
    expect(correct.mock.lastCall?.[0]).toHaveLength(width * height * 3);
    await lab(true);
    expect(correct).toHaveBeenCalledTimes(1);
    // Il n'a pas appris les objets.
    await lab(true, "object");
    expect(correct).toHaveBeenCalledTimes(1);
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

describe("measureMaskLayout", () => {
  it("lit la fenêtre sur les fichiers de la série, sans se bloquer sur un illisible", async () => {
    const files = await Promise.all(
      Array.from({ length: 8 }, async (_, i) => {
        const file = path.join(dir, `carte-${i}.png`);
        const art = { width: 400, height: 300, channels: 3 as const };
        await sharp({
          create: { width, height, channels: 3, background: "#a22" },
        })
          .composite([
            {
              input: await sharp({
                create: { ...art, background: `hsl(${i * 45}, 90%, 60%)` },
              })
                .png()
                .toBuffer(),
              left: 100,
              top: 100,
            },
          ])
          .png()
          .toFile(file);
        return file;
      }),
    );
    const measured = await measureMaskLayout(files[0]!, [
      ...files,
      path.join(dir, "absente.png"),
    ]);
    expect(measured?.cards).toBe(7);
    measured!.layout.window.forEach((value, i) =>
      expect(Math.abs(value - [100, 100, 500, 400][i]!)).toBeLessThanOrEqual(
        10,
      ),
    );
    expect(await measureMaskLayout(files[0]!, files.slice(0, 3))).toBeNull();

    // Un trait identique sur toutes les cartes reste mat, à sa forme.
    const lined = await Promise.all(
      files.map(async (file, i) => {
        const to = path.join(dir, `trait-${i}.png`);
        const line = { width: 100, height: 10, channels: 3 as const };
        await sharp(file)
          .composite([
            {
              input: await sharp({ create: { ...line, background: "#111" } })
                .png()
                .toBuffer(),
              left: 120,
              top: 120,
            },
          ])
          .toFile(to);
        return to;
      }),
    );
    const { mask } = await runMaskLab({
      face: lined[0]!,
      layout: { window: [100, 100, 500, 400] },
      existing: [],
      series: lined,
      open,
    });
    const drawn = await sharp(Buffer.from(mask.split(",")[1]!, "base64"))
      .toColourspace("b-w")
      .raw()
      .toBuffer();
    expect(drawn[125 * width + 150]).toBe(0);
    expect(drawn[140 * width + 150]).toBe(255);
  });
});
