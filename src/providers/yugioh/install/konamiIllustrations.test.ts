import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";

import sharp from "sharp";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { stampFaceArtMetaFromBasename } from "@/core/enrich/media/faceArtMeta";
import { packCardDir, packSyncedSourcePath } from "@/lib/packPaths";

import { konamiArtFile, type KonamiArt } from "../sources/konamiArt";
import {
  KONAMI_ILLUSTRATION_FILE,
  linkKonamiIllustrations,
} from "./konamiIllustrations";

let root: string;
beforeAll(() => {
  root = mkdtempSync(path.join(os.tmpdir(), "konami-link-"));
  vi.stubEnv("PLACARR_DATA_DIR", root);
});
afterAll(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

/** Un dessin carré : des disques posés selon une graine. */
function drawing(seed: number): Promise<Buffer> {
  let state = seed;
  const next = () => (state = (state * 16807) % 2147483647) / 2147483647;
  const discs = Array.from({ length: 25 }, () => {
    const [r, g, b] = [next(), next(), next()].map((c) => Math.round(c * 255));
    return `<circle cx="${next() * 512}" cy="${next() * 512}" r="${30 + next() * 90}" fill="rgb(${r},${g},${b})"/>`;
  });
  return sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><rect width="100%" height="100%" fill="#777"/>${discs.join("")}</svg>`,
    ),
  )
    .png()
    .toBuffer();
}

const print = (number: string, over: object = {}) => ({
  printKey: `yugioh:tst-${number}`,
  setCode: "tst",
  number,
  lang: number.slice(0, 2),
  art: "art.ygoprodeck.webp",
  rarity: null,
  date: "2026-07-02",
  card: { passcode: "123", kind: "effect", level: 4 },
  ...over,
});
const dirOf = ({ setCode, lang, number }: ReturnType<typeof print>) =>
  packCardDir("yugioh", { set: setCode, lang, card: number });

/** Une carte au gabarit actuel, dessin dans sa fenêtre. */
async function writeFace(row: ReturnType<typeof print>, seed: number) {
  mkdirSync(dirOf(row), { recursive: true });
  await sharp({
    create: { width: 600, height: 825, channels: 3, background: "#c96" },
  })
    .composite([
      {
        input: await sharp(await drawing(seed))
          .resize(458, 431, { fit: "fill" })
          .toBuffer(),
        left: 71,
        top: 150,
      },
    ])
    .webp()
    .toFile(path.join(dirOf(row), row.art));
}

const art = (konamiId: number): KonamiArt => ({
  konamiId,
  url: `https://www.yugioh-card.com/eu/wp-content/uploads/2026/03/Y_${konamiId}_1.webp`,
  page: "https://www.yugioh-card.com/eu/fr/product/chaos-origins/",
  observed: "2026-12-29",
});

it("n'accroche une illustration qu'aux tirages qui montrent son dessin", async () => {
  const same = print("fr001");
  const reprint = print("en009");
  // Série sans date connue : l'âge du cadre se prouve par la ressemblance.
  const undated = print("fr003", { art: "art.scanflip.webp", date: null });
  const otherArt = print("fr050");
  const otherCard = print("fr002", {
    card: { passcode: "456", kind: "effect", level: 4 },
  });
  await writeFace(same, 11);
  await writeFace(reprint, 11);
  await writeFace(undated, 11);
  await writeFace(otherArt, 77);
  await writeFace(otherCard, 11);
  for (const [id, seed] of [
    [1001, 11],
    [1002, 11],
  ] as const) {
    const file = konamiArtFile(art(id));
    mkdirSync(path.dirname(file), { recursive: true });
    await sharp(await drawing(seed)).toFile(file);
  }

  const run = await linkKonamiIllustrations({
    illustrations: [art(1001), art(1002)],
    passcodeOf: new Map([[1001, "123"]]),
    prints: [same, reprint, undated, otherArt, otherCard],
  });
  expect(run).toEqual({
    linked: 1,
    prints: 3,
    apart: [{ konamiId: 1002, why: "card-unknown" }],
  });
  const has = (row: ReturnType<typeof print>) =>
    existsSync(path.join(dirOf(row), KONAMI_ILLUSTRATION_FILE));
  expect([same, reprint, undated, otherArt, otherCard].map(has)).toEqual([
    true,
    true,
    true,
    false,
    false,
  ]);

  const { prints } = JSON.parse(
    readFileSync(
      packSyncedSourcePath("yugioh", "konami-illustration-prints.json"),
      "utf8",
    ),
  );
  expect(prints["yugioh:tst-fr001"].fr).toMatchObject({
    provider: "konami",
    url: art(1001).url,
    page: art(1001).page,
    observed: "2026-12-29",
  });
});

it("range le fichier comme illustration, jamais comme face", () => {
  expect(stampFaceArtMetaFromBasename(KONAMI_ILLUSTRATION_FILE).artKind).toBe(
    "illustration",
  );
});
