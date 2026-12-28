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
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

let root: string;
vi.mock("@/lib/packPaths", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/lib/packPaths")>();
  const at = (...parts: string[]) => path.join(root, ...parts);
  return {
    ...mod,
    foilPackDir: () => at("foil"),
    packCardDir: (
      _pack: string,
      { lang, set, card }: { lang: string; set: string; card: string },
    ) => at("cards", lang, set, card),
    packSyncedSourcePath: (_pack: string, name: string) => at("sources", name),
  };
});

import {
  ILLUSTRATION_FILE,
  sameArtScore,
  syncOverframes,
  writeOverframeImages,
} from "./overframes";

const W = 320;
const H = 468;

/** Un dessin : des disques posés selon une graine, sur un fond uni. */
function drawing(seed: number): string {
  let state = seed;
  const next = () => (state = (state * 16807) % 2147483647) / 2147483647;
  const discs = Array.from({ length: 40 }, () => {
    const grey = Math.round(next() * 255);
    return `<circle cx="${next() * W}" cy="${next() * H}" r="${10 + next() * 30}" fill="rgb(${grey},${grey},${grey})"/>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="100%" height="100%" fill="#777"/>${discs.join("")}</svg>`;
}

/** L'image du jeu : le même dessin, transparent au centre. */
async function gameImage(seed: number, file: string) {
  const rgb = await sharp(Buffer.from(drawing(seed)))
    .removeAlpha()
    .raw()
    .toBuffer();
  const rgba = Buffer.alloc(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    rgb.copy(rgba, i * 4, i * 3, i * 3 + 3);
    const x = i % W;
    const y = Math.floor(i / W);
    rgba[i * 4 + 3] = x > 40 && x < 280 && y > 60 && y < 320 ? 0 : 255;
  }
  await sharp(rgba, { raw: { width: W, height: H, channels: 4 } })
    .png()
    .toFile(file);
}

/** La face imprimée : le même dessin, un peu décalé, avec du texte. */
async function printedFace(seed: number, file: string) {
  mkdirSync(path.dirname(file), { recursive: true });
  await sharp(Buffer.from(drawing(seed)))
    .extract({ left: 4, top: 5, width: W - 8, height: H - 10 })
    .composite([
      {
        input: Buffer.from(
          `<svg width="${W - 8}" height="100"><rect width="100%" height="100%" fill="#fff"/></svg>`,
        ),
        left: 0,
        top: H - 120,
      },
    ])
    .webp()
    .toFile(file);
}

const print = (number: string) => ({
  printKey: `yugioh:tst-${number}`,
  setCode: "tst",
  number,
  lang: "fr",
  art: "art.scan.webp",
  rarity: null,
  date: null,
  card: { passcode: "123", kind: "effect", level: 4 },
});

beforeAll(async () => {
  root = mkdtempSync(path.join(os.tmpdir(), "overframes-"));
  mkdirSync(path.join(root, "foil", "overframe"), { recursive: true });
  await gameImage(11, path.join(root, "foil/overframe/1.png"));
  await gameImage(99, path.join(root, "foil/overframe/2.png"));
  await printedFace(11, path.join(root, "cards/fr/tst/fr001/art.scan.webp"));
  await printedFace(42, path.join(root, "cards/fr/tst/fr002/art.scan.webp"));
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe("ressemblance d'une face et de l'illustration du jeu", () => {
  it("voit le dessin sous la partie transparente", async () => {
    const game = path.join(root, "foil/overframe/1.png");
    const face = (number: string) =>
      path.join(root, "cards/fr/tst", number, "art.scan.webp");
    expect(await sameArtScore(face("fr001"), game)).toBeGreaterThan(0.6);
    expect(await sameArtScore(face("fr002"), game)).toBeLessThan(0.3);
  });
});

it("sépare l'image de son détourage, au format d'une carte", async () => {
  const source = path.join(root, "foil/overframe/1.png");
  await writeOverframeImages(source, path.join(root, "t"), "1");
  const at = async (name: string) => {
    const { data, info } = await sharp(path.join(root, "t/overframe", name))
      .raw()
      .toBuffer({ resolveWithObject: true });
    return { data, info, center: 180 * info.width + (info.width >> 1) };
  };
  const image = await at("1.webp");
  expect(image.info).toMatchObject({ width: 321, height: H, channels: 3 });
  // Le personnage, transparent dans le jeu, garde ses couleurs.
  const original = await sharp(source).raw().toBuffer();
  const shown = image.data[image.center * 3]!;
  expect(Math.abs(shown - original[(180 * W + W / 2) * 4]!)).toBeLessThan(12);
  const cutout = await at("1-detourage.webp");
  expect(cutout.info).toMatchObject({ width: 321, height: H });
  expect(cutout.data[cutout.center * cutout.info.channels]).toBe(0);
  expect(cutout.data[0]).toBe(255);
});

it("ne relie que le tirage prouvé et liste le reste à part", async () => {
  const run = () =>
    syncOverframes({
      illustrations: {
        "1": { passcode: "123", art: "overframe/1.png" },
        "2": { passcode: "123", art: "overframe/2.png" },
        "3": { passcode: null, art: "overframe/absente.png" },
      },
      prints: [print("fr001"), print("fr002")] as never,
      nameOf: () => "Carte",
    });
  expect(await run()).toEqual({ linked: 1, prints: 1, apart: ["2", "3"] });
  const card = (number: string) =>
    existsSync(path.join(root, "cards/fr/tst", number, ILLUSTRATION_FILE));
  expect(card("fr001")).toBe(true);
  expect(card("fr002")).toBe(false);

  const { samples } = JSON.parse(
    readFileSync(path.join(root, "foil/samples.json"), "utf8"),
  );
  // Une image absente n'est pas proposée.
  expect(samples.map(({ label }: { label: string }) => label)).toEqual([
    "Carte · TST-FR001",
    "Carte",
  ]);
  // Relancer ne change rien.
  expect((await run()).prints).toBe(1);
});
