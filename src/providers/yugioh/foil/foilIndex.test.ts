import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import sharp from "sharp";
import { afterAll, describe, expect, it } from "vitest";

import { MASK_FRAME } from "@/providers/shared/cardFoilMask/foilMask";
import { yugiohEffectPack } from "@/effects/yugioh";

import { decorateYugiohCandidate, YUGIOH_FOIL_FINISH } from "./foilIndex";
import { writeYugiohMasks } from "./syncFoilMasks";

const dir = mkdtempSync(path.join(tmpdir(), "ygo-masks-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const base = {
  printKey: "yugioh:lob-en001",
  title: "x",
  reference: "LOB-EN001",
};

describe("pose sur la carte", () => {
  it("donne le masque de la langue montrée", () => {
    const index = {
      version: 1,
      observedAt: "2026-12-27T00:00:00.000Z",
      prints: { [base.printKey]: { en: "standard-art.webp" } },
    };
    const row = { printKey: base.printKey, lang: "en" };
    expect(decorateYugiohCandidate(base, row, index)).toMatchObject({
      finishes: [YUGIOH_FOIL_FINISH],
      plainFinishes: [],
      foilMaskUrl: "/assets/yugioh/textures/masks/standard-art.webp",
    });
    expect(decorateYugiohCandidate(base, { ...row, lang: "fr" }, index)).toBe(
      base,
    );
    expect(decorateYugiohCandidate(base, row, null)).toBe(base);
  });

  it("a un rendu pour cette finition, sans masque de secours", () => {
    expect(
      yugiohEffectPack.resolveCss(YUGIOH_FOIL_FINISH, null).finishShaderId,
    ).toBeTruthy();
    expect(
      yugiohEffectPack.resolveCss("normal", null).finishShaderId,
    ).toBeNull();
    // Une carte dont la zone n'est pas attestée doit rester mate.
    expect(yugiohEffectPack.fallbackFoilMaskUrl ?? null).toBeNull();
  });
});

describe("écriture des masques", () => {
  const card = { passcode: "7", kind: "effect", level: 4 };
  const print = {
    printKey: "yugioh:lob-en001",
    lang: "en",
    rarity: "Ultra Rare",
    setCode: "lob",
    date: "2002-03-08",
    art: "art.ygoprodeck.webp",
    card,
  };

  it("ajoute le nom au masque de la mise en page, et ne refait rien ensuite", async () => {
    const face = path.join(dir, "face.png");
    const name = await sharp({
      create: { width: 120, height: 24, channels: 3, background: "#080808" },
    })
      .png()
      .toBuffer();
    await sharp({
      create: { width: 813, height: 1185, channels: 3, background: "#c05a32" },
    })
      .composite([{ input: name, left: 80, top: 80 }])
      .png()
      .toFile(face);

    const run = () =>
      writeYugiohMasks({ prints: [print], dir, faceOf: () => face });
    const first = await run();
    const file = "names/7-standard-art.webp";
    expect(first.prints).toEqual({ [print.printKey]: { en: file } });
    expect(first.written).toBe(2);
    const { data } = await sharp(path.join(dir, file))
      .toColourspace("b-w")
      .raw()
      .toBuffer({ resolveWithObject: true });
    const at = (x: number, y: number) => data[y * MASK_FRAME.width + x];
    expect([at(80, 63), at(400, 63), at(300, 360)]).toEqual([255, 0, 255]);
    expect((await run()).written).toBe(0);
  });

  it("garde le masque sans nom quand l'image est illisible, et rien pour une Rare", async () => {
    const result = await writeYugiohMasks({
      prints: [
        { ...print, card: { ...card, passcode: "8" } },
        {
          ...print,
          printKey: "yugioh:lob-en002",
          rarity: "Rare",
          card: { ...card, passcode: "8" },
        },
      ],
      dir,
      faceOf: () => path.join(dir, "absente.png"),
    });
    expect(result.prints).toEqual({
      [print.printKey]: { en: "standard-art.webp" },
    });
    expect(result.skipped["name-only"]).toBe(1);
  });
});
